import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Clock3,
  Database,
  FileCode2,
  Gauge,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react'
import { ApiError, api } from '../api'
import type {
  DeveloperApiEndpoint,
  DeveloperConfiguration,
  DeveloperDatabaseDiagnostics,
  DeveloperDiagnosticEvent,
  DeveloperDiagnosticEventDetail,
  DeveloperHealth,
  DeveloperSessionInfo,
} from '../developerTypes'
import './DeveloperDiagnosticsApp.css'

type DashboardTab = 'health' | 'errors' | 'api' | 'database' | 'endpoints' | 'configuration'
type DiagnosticFilters = {
  query: string
  severity: string
  module: string
  status: string
  start: string
  end: string
}

const SESSION_KEY = 'kalitusi-developer-diagnostics-session'

const navigation: Array<{
  id: DashboardTab
  label: string
  icon: typeof Activity
}> = [
  { id: 'health', label: 'System health', icon: Gauge },
  { id: 'errors', label: 'Error monitoring', icon: AlertTriangle },
  { id: 'api', label: 'API monitoring', icon: Activity },
  { id: 'database', label: 'Database diagnostics', icon: Database },
  { id: 'endpoints', label: 'API endpoints', icon: FileCode2 },
  { id: 'configuration', label: 'Configuration', icon: ShieldCheck },
]

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function formatTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function statusClass(value: string): string {
  return value === 'healthy' || value === 'up_to_date' || value === 'enabled'
    ? 'is-healthy'
    : value === 'pending' || value === 'configured'
      ? 'is-warning'
      : 'is-unavailable'
}

export function DeveloperDiagnosticsApp() {
  const [token, setToken] = useState(
    () => window.sessionStorage.getItem(SESSION_KEY) ?? '',
  )
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [checkingSession, setCheckingSession] = useState(Boolean(token))
  const [sessionInfo, setSessionInfo] = useState<DeveloperSessionInfo | null>(null)
  const [activeTab, setActiveTab] = useState<DashboardTab>('health')
  const [health, setHealth] = useState<DeveloperHealth | null>(null)
  const [errors, setErrors] = useState<DeveloperDiagnosticEvent[]>([])
  const [apiRequests, setApiRequests] = useState<DeveloperDiagnosticEvent[]>([])
  const [endpoints, setEndpoints] = useState<DeveloperApiEndpoint[]>([])
  const [database, setDatabase] = useState<DeveloperDatabaseDiagnostics | null>(null)
  const [configuration, setConfiguration] = useState<DeveloperConfiguration | null>(null)
  const [selectedError, setSelectedError] = useState<DeveloperDiagnosticEventDetail | null>(null)
  const [loadError, setLoadError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState<DiagnosticFilters>({
    query: '',
    severity: '',
    module: '',
    status: 'open',
    start: '',
    end: '',
  })
  const loadErrors = useCallback(async (activeToken: string) => {
    const result = await api.developerErrors(activeToken, {
      q: filter.query,
      severity: filter.severity,
      module: filter.module,
      status: filter.status,
      start: filter.start,
      end: filter.end,
      limit: '100',
    })
    setErrors(result.events)
  }, [filter])

  const refreshDashboard = useCallback(async (activeToken: string) => {
    setRefreshing(true)
    setLoadError('')
    const results = await Promise.allSettled([
      api.developerHealth(activeToken),
      api.developerErrors(activeToken, {
        q: filter.query,
        severity: filter.severity,
        module: filter.module,
        status: filter.status,
        start: filter.start,
        end: filter.end,
        limit: '100',
      }),
      api.developerApiMonitor(activeToken),
      api.developerEndpoints(activeToken),
      api.developerDatabaseDiagnostics(activeToken),
      api.developerConfiguration(activeToken),
    ])
    const sessionExpired = results.some(
      (result) =>
        result.status === 'rejected'
        && result.reason instanceof ApiError
        && result.reason.status === 401,
    )
    if (sessionExpired) {
      window.sessionStorage.removeItem(SESSION_KEY)
      window.history.replaceState(
        {},
        document.title,
        `${import.meta.env.BASE_URL}#/developer`,
      )
      setToken('')
      setSessionInfo(null)
      setLoginError('The diagnostics session expired. Sign in again to continue.')
      setRefreshing(false)
      return
    }
    let failed = false
    const [healthResult, errorsResult, apiResult, endpointsResult, databaseResult, configResult] = results
    if (healthResult.status === 'fulfilled') setHealth(healthResult.value)
    else failed = true
    if (errorsResult.status === 'fulfilled') setErrors(errorsResult.value.events)
    else failed = true
    if (apiResult.status === 'fulfilled') setApiRequests(apiResult.value.requests)
    else failed = true
    if (endpointsResult.status === 'fulfilled') setEndpoints(endpointsResult.value.endpoints)
    else failed = true
    if (databaseResult.status === 'fulfilled') setDatabase(databaseResult.value)
    else failed = true
    if (configResult.status === 'fulfilled') setConfiguration(configResult.value)
    else failed = true
    if (failed) setLoadError('Some diagnostic modules could not be refreshed.')
    setRefreshing(false)
  }, [filter])

  const refreshDashboardRef = useRef(refreshDashboard)

  useEffect(() => {
    refreshDashboardRef.current = refreshDashboard
  }, [refreshDashboard])

  useEffect(() => {
    if (!token) return
    let active = true
    void api.developerSession(token).then((session) => {
      if (!active) return
      setSessionInfo(session)
      setCheckingSession(false)
      void refreshDashboardRef.current(token)
    }).catch(() => {
      if (!active) return
      window.sessionStorage.removeItem(SESSION_KEY)
      setToken('')
      setSessionInfo(null)
      setCheckingSession(false)
      setLoginError('The diagnostics session expired. Sign in again to continue.')
    })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    if (!token || activeTab !== 'errors') return
    const timer = window.setTimeout(() => void loadErrors(token), 250)
    return () => window.clearTimeout(timer)
  }, [token, activeTab, loadErrors])

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setLoginError('')
    try {
      const response = await api.developerLogin(username.trim(), password)
      window.sessionStorage.setItem(SESSION_KEY, response.token)
      window.history.replaceState(
        {},
        document.title,
        `${import.meta.env.BASE_URL}#/developer/dashboard`,
      )
      setToken(response.token)
      setSessionInfo({
        role: response.role,
        expires_at: response.expires_at,
        session_reference: '',
      })
      setPassword('')
    } catch (error: unknown) {
      setLoginError(
        error instanceof ApiError
          ? error.message
          : 'Unable to reach the diagnostics service. Try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const logout = async () => {
    if (token) {
      try {
        await api.developerLogout(token)
      } catch {
        setLoadError('The session could not be confirmed as revoked by the server.')
      }
    }
    window.sessionStorage.removeItem(SESSION_KEY)
    window.history.replaceState(
      {},
      document.title,
      `${import.meta.env.BASE_URL}#/developer`,
    )
    setToken('')
    setSessionInfo(null)
  }

  const openError = async (event: DeveloperDiagnosticEvent) => {
    if (!token) return
    try {
      setSelectedError(await api.developerErrorDetail(token, event.id))
    } catch (error: unknown) {
      setLoadError(messageFrom(error, 'Diagnostic details could not be loaded.'))
    }
  }

  const resolveError = async () => {
    if (!token || !selectedError) return
    try {
      await api.resolveDeveloperError(token, selectedError.id)
      setSelectedError({ ...selectedError, status: 'resolved' })
      await loadErrors(token)
    } catch (error: unknown) {
      setLoadError(messageFrom(error, 'The diagnostic event could not be resolved.'))
    }
  }

  const activeTabInfo = useMemo(
    () => navigation.find(({ id }) => id === activeTab) ?? navigation[0],
    [activeTab],
  )

  if (checkingSession) {
    return <main className="developer-loading">Verifying diagnostics session…</main>
  }

  if (!token) {
    return (
      <main className="developer-login-screen">
        <section className="developer-login-card">
          <a className="developer-back-link" href={import.meta.env.BASE_URL}>
            <ArrowLeft size={15} /> Staff sign in
          </a>
          <div className="developer-brand-mark"><KeyRound size={22} /></div>
          <p className="developer-eyebrow">KALITUSI · BREAK-GLASS ACCESS</p>
          <h1>Developer diagnostics</h1>
          <p className="developer-login-copy">
            Restricted technical access. Sign-in attempts and diagnostic activity are audited.
            Business administration permissions are not included.
          </p>
          <form onSubmit={submitLogin} className="developer-login-form">
            <label>
              <span>Developer username</span>
              <input
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            {loginError && <p className="developer-form-error" role="alert">{loginError}</p>}
            <button type="submit" disabled={submitting}>
              {submitting ? 'Verifying…' : 'Sign in to diagnostics'}
            </button>
          </form>
          <p className="developer-login-note">
            Access is environment-configured, rate-limited, and expires automatically.
          </p>
        </section>
      </main>
    )
  }

  return (
    <div className="developer-shell">
      <aside className="developer-sidebar">
        <a className="developer-dashboard-brand" href={`${import.meta.env.BASE_URL}#/developer`}>
          <span><KeyRound size={18} /></span>
          <span><strong>Kalitusi</strong><small>DIAGNOSTICS</small></span>
        </a>
        <div className="developer-access-state">
          <span className="developer-online-dot" />
          <span>Read-only technical access</span>
        </div>
        <nav className="developer-nav" aria-label="Diagnostics modules">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              type="button"
              key={id}
              className={activeTab === id ? 'active' : ''}
              onClick={() => setActiveTab(id)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="developer-sidebar-bottom">
          <div className="developer-expiry">
            <Clock3 size={15} />
            <span>Session expires<br /><strong>{formatTime(sessionInfo?.expires_at)}</strong></span>
          </div>
          <button type="button" className="developer-logout" onClick={() => void logout()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>

      <main className="developer-main">
        <header className="developer-topbar">
          <div>
            <p className="developer-eyebrow">TECHNICAL OPERATIONS</p>
            <h1>{activeTabInfo.label}</h1>
          </div>
          <button
            type="button"
            className="developer-refresh"
            onClick={() => void refreshDashboard(token)}
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? 'spinning' : ''} />
            Refresh diagnostics
          </button>
        </header>

        <div className="developer-content">
          {loadError && <div className="developer-notice" role="status">{loadError}</div>}
          {activeTab === 'health' && (
            <HealthPanel health={health} />
          )}
          {activeTab === 'errors' && (
            <ErrorsPanel
              errors={errors}
              filter={filter}
              selectedError={selectedError}
              onFilterChange={(key, value) => setFilter((current) => ({ ...current, [key]: value }))}
              onOpen={openError}
              onClose={() => setSelectedError(null)}
              onResolve={() => void resolveError()}
            />
          )}
          {activeTab === 'api' && <ApiPanel requests={apiRequests} token={token} />}
          {activeTab === 'database' && <DatabasePanel database={database} />}
          {activeTab === 'endpoints' && <EndpointsPanel endpoints={endpoints} />}
          {activeTab === 'configuration' && <ConfigurationPanel configuration={configuration} />}
        </div>
      </main>
    </div>
  )
}

function HealthPanel({ health }: { health: DeveloperHealth | null }) {
  if (!health) return <p className="developer-empty">Health information is not available.</p>
  const cards = [
    { label: 'Backend', value: health.backend.status, detail: `${health.backend.uptime_seconds}s uptime`, icon: Server },
    { label: 'API', value: health.api.status, detail: `Version ${health.api.version}`, icon: Activity },
    { label: 'Database', value: health.database.status, detail: health.database.response_time_ms === null ? 'No connection' : `${health.database.response_time_ms} ms`, icon: Database },
    { label: 'Migrations', value: health.database.migration_status, detail: `${health.database.pending_migrations.length} pending`, icon: FileCode2 },
  ]
  return (
    <div className="developer-panel-stack">
      <section className="developer-health-grid">
        {cards.map(({ label, value, detail, icon: Icon }) => (
          <article className="developer-health-card" key={label}>
            <div className="developer-card-icon"><Icon size={18} /></div>
            <span>{label}</span>
            <strong className={statusClass(value)}>{value.replaceAll('_', ' ')}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </section>
      <section className="developer-panel">
        <div className="developer-panel-heading">
          <div><h2>Service dependencies</h2><p>Configuration state only; secret values are never displayed.</p></div>
        </div>
        <div className="developer-dependency-list">
          {Object.entries(health.integrations).map(([name, value]) => (
            <div className="developer-dependency" key={name}>
              <span>{name}</span><StatusBadge value={value} />
            </div>
          ))}
          <div className="developer-dependency">
            <span>Background workers</span><StatusBadge value={health.background_tasks.status} />
          </div>
          <p className="developer-muted">{health.background_tasks.detail}</p>
        </div>
      </section>
      <section className="developer-panel">
        <div className="developer-panel-heading">
          <div><h2>Recent backend failures</h2><p>Latest captured server-side exceptions.</p></div>
        </div>
        <EventTable events={health.recent_failures} />
      </section>
    </div>
  )
}

function ErrorsPanel({
  errors,
  filter,
  selectedError,
  onFilterChange,
  onOpen,
  onClose,
  onResolve,
}: {
  errors: DeveloperDiagnosticEvent[]
  filter: DiagnosticFilters
  selectedError: DeveloperDiagnosticEventDetail | null
  onFilterChange: (key: keyof DiagnosticFilters, value: string) => void
  onOpen: (event: DeveloperDiagnosticEvent) => void
  onClose: () => void
  onResolve: () => void
}) {
  return (
    <section className="developer-panel">
      <div className="developer-panel-heading">
        <div><h2>Application errors</h2><p>Backend, API, database, and staff-portal diagnostics.</p></div>
      </div>
      <div className="developer-filter-bar">
        <label className="developer-search"><Search size={16} /><input placeholder="Search message, endpoint, request ID" value={filter.query} onChange={(event) => onFilterChange('query', event.target.value)} /></label>
        <input aria-label="Filter by module" placeholder="Module" value={filter.module} onChange={(event) => onFilterChange('module', event.target.value)} />
        <select aria-label="Filter by severity" value={filter.severity} onChange={(event) => onFilterChange('severity', event.target.value)}>
          <option value="">All severities</option><option value="critical">Critical</option><option value="error">Error</option><option value="warning">Warning</option><option value="info">Info</option>
        </select>
        <select aria-label="Filter by status" value={filter.status} onChange={(event) => onFilterChange('status', event.target.value)}>
          <option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All statuses</option>
        </select>
        <label className="developer-date-filter"><span>From</span><input type="date" value={filter.start} onChange={(event) => onFilterChange('start', event.target.value)} /></label>
        <label className="developer-date-filter"><span>To</span><input type="date" value={filter.end} onChange={(event) => onFilterChange('end', event.target.value)} /></label>
      </div>
      <EventTable events={errors} onSelect={onOpen} />
      <ErrorDetailModal
        selectedError={selectedError}
        onClose={onClose}
        onResolve={onResolve}
      />
    </section>
  )
}

function ErrorDetailModal({
  selectedError,
  onClose,
  onResolve,
}: {
  selectedError: DeveloperDiagnosticEventDetail | null
  onClose: () => void
  onResolve?: () => void
}) {
  if (!selectedError) return null
  return (
    <div className="developer-modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="developer-error-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="developer-error-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="developer-modal-close" type="button" aria-label="Close error details" onClick={onClose}>×</button>
        <p className="developer-eyebrow">{selectedError.source} · {selectedError.module || 'application'}</p>
        <h2 id="developer-error-title">{selectedError.message}</h2>
        <dl className="developer-event-meta">
          <div><dt>Occurred</dt><dd>{formatTime(selectedError.occurred_at)}</dd></div>
          <div><dt>Endpoint</dt><dd>{selectedError.method} {selectedError.endpoint || '—'}</dd></div>
          <div><dt>HTTP status</dt><dd>{selectedError.status_code ?? '—'}</dd></div>
          <div><dt>Request ID</dt><dd>{selectedError.request_id || '—'}</dd></div>
          <div><dt>Source IP</dt><dd>{selectedError.ip_address ?? '—'}</dd></div>
          <div><dt>Status</dt><dd>{selectedError.status}</dd></div>
        </dl>
        <h3>Stack trace</h3>
        <pre className="developer-stack-trace">{selectedError.stack_trace || 'No stack trace was captured for this event.'}</pre>
        <h3>Request metadata</h3>
        <pre className="developer-stack-trace">{JSON.stringify(selectedError.metadata, null, 2)}</pre>
        {selectedError.status === 'open' && onResolve && (
          <button className="developer-primary-button" type="button" onClick={onResolve}>
            Mark resolved
          </button>
        )}
      </section>
    </div>
  )
}

function EventTable({
  events,
  onSelect,
}: {
  events: DeveloperDiagnosticEvent[]
  onSelect?: (event: DeveloperDiagnosticEvent) => void
}) {
  if (!events.length) return <p className="developer-empty">No matching diagnostic events.</p>
  return (
    <div className="developer-table-wrap">
      <table className="developer-table">
        <thead><tr><th>Time</th><th>Severity</th><th>Module</th><th>Request</th><th>Message</th></tr></thead>
        <tbody>
          {events.map((event) => (
            <tr
              key={event.id}
              onClick={() => onSelect?.(event)}
              tabIndex={onSelect ? 0 : -1}
              onKeyDown={(keyboardEvent) => {
                if (
                  onSelect
                  && (keyboardEvent.key === 'Enter' || keyboardEvent.key === ' ')
                ) {
                  keyboardEvent.preventDefault()
                  onSelect(event)
                }
              }}
            >
              <td>{formatTime(event.occurred_at)}</td>
              <td><SeverityBadge value={event.severity} /></td>
              <td>{event.module || event.source}</td>
              <td>{event.status_code ?? '—'}{event.request_id ? <small>{event.request_id}</small> : null}</td>
              <td><strong>{event.message}</strong><small>{event.method} {event.endpoint}</small></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ApiPanel({
  requests,
  token,
}: {
  requests: DeveloperDiagnosticEvent[]
  token: string
}) {
  const [selectedError, setSelectedError] = useState<DeveloperDiagnosticEventDetail | null>(null)
  const [detailError, setDetailError] = useState('')

  const openRequest = async (event: DeveloperDiagnosticEvent) => {
    setDetailError('')
    try {
      setSelectedError(await api.developerErrorDetail(token, event.id))
    } catch (error: unknown) {
      setDetailError(messageFrom(error, 'Request details could not be loaded.'))
    }
  }

  return (
    <section className="developer-panel">
      <div className="developer-panel-heading">
        <div><h2>Failed and slow API requests</h2><p>Request IDs and response metadata only; payloads are not captured.</p></div>
      </div>
      {detailError && <p className="developer-notice" role="alert">{detailError}</p>}
      <EventTable events={requests} onSelect={openRequest} />
      <ErrorDetailModal
        selectedError={selectedError}
        onClose={() => setSelectedError(null)}
      />
    </section>
  )
}

function DatabasePanel({ database }: { database: DeveloperDatabaseDiagnostics | null }) {
  if (!database) return <p className="developer-empty">Database diagnostics are not available.</p>
  return (
    <div className="developer-panel-stack">
      <section className="developer-health-grid developer-health-grid-compact">
        <article className="developer-health-card"><Database size={18} /><span>Connection</span><strong className={statusClass(database.connection)}>{database.connection}</strong></article>
        <article className="developer-health-card"><Clock3 size={18} /><span>Response time</span><strong>{database.response_time_ms === null ? '—' : `${database.response_time_ms} ms`}</strong></article>
        <article className="developer-health-card"><FileCode2 size={18} /><span>Migrations</span><strong className={statusClass(database.migration_status)}>{database.migration_status.replaceAll('_', ' ')}</strong></article>
      </section>
      <section className="developer-health-grid developer-health-grid-compact">
        <article className="developer-health-card"><Gauge size={18} /><span>Slow-query requests · {database.query_performance.window_minutes}m</span><strong>{database.query_performance.slow_query_requests}</strong></article>
        <article className="developer-health-card"><Database size={18} /><span>Queries observed</span><strong>{database.query_performance.queries_observed}</strong></article>
        <article className="developer-health-card"><AlertTriangle size={18} /><span>Slow queries</span><strong>{database.query_performance.slow_queries_observed}</strong></article>
        <article className="developer-health-card"><Clock3 size={18} /><span>Maximum query time</span><strong>{database.query_performance.maximum_query_duration_ms} ms</strong></article>
      </section>
      <section className="developer-panel">
        <div className="developer-panel-heading"><div><h2>Migration status</h2><p>Pending schema changes: {database.pending_migrations.length}</p></div></div>
        {database.pending_migrations.length
          ? <ul className="developer-pending-list">{database.pending_migrations.map((migration) => <li key={migration}>{migration}</li>)}</ul>
          : <p className="developer-empty">No unapplied migrations.</p>}
        <p className="developer-muted">{database.query_details}</p>
      </section>
      <section className="developer-panel">
        <div className="developer-panel-heading"><div><h2>Failed database operations</h2><p>SQL text and query parameters are never collected.</p></div></div>
        <EventTable events={database.failed_operations} />
      </section>
    </div>
  )
}

function EndpointsPanel({ endpoints }: { endpoints: DeveloperApiEndpoint[] }) {
  return (
    <section className="developer-panel">
      <div className="developer-panel-heading"><div><h2>Registered API endpoints</h2><p>{endpoints.length} routes exposed by the backend URL configuration.</p></div></div>
      {!endpoints.length ? <p className="developer-empty">No API routes are available.</p> : (
        <div className="developer-table-wrap">
          <table className="developer-table developer-endpoints-table">
            <thead><tr><th>Path</th><th>Name</th><th>View</th><th>Methods</th></tr></thead>
            <tbody>{endpoints.map((endpoint) => <tr key={`${endpoint.path}-${endpoint.name}`}><td><code>{endpoint.path}</code></td><td>{endpoint.name}</td><td>{endpoint.view}</td><td>{endpoint.methods.join(', ')}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function ConfigurationPanel({ configuration }: { configuration: DeveloperConfiguration | null }) {
  if (!configuration) return <p className="developer-empty">Configuration status is not available.</p>
  return (
    <section className="developer-panel">
      <div className="developer-panel-heading"><div><h2>Safe configuration status</h2><p>Only configured/unconfigured states are shown. Secret values are never returned.</p></div></div>
      <div className="developer-config-grid">
        <div><span>Developer access</span><StatusBadge value={configuration.developer_access} /></div>
        <div><span>Debug mode</span><StatusBadge value={configuration.debug_mode ? 'enabled' : 'disabled'} /></div>
        <div><span>Session lifetime</span><strong>{Math.round(configuration.session_ttl_seconds / 60)} minutes</strong></div>
        {Object.entries(configuration.configured_integrations).map(([name, isConfigured]) => (
          <div key={name}><span>{name}</span><StatusBadge value={isConfigured ? 'configured' : 'unconfigured'} /></div>
        ))}
      </div>
      <div className="developer-safety-note"><ShieldCheck size={18} /><p>Technical access is read-only for business data. This dashboard has no financial, inventory, staff, or account-management operations.</p></div>
    </section>
  )
}

function StatusBadge({ value }: { value: string }) {
  const isPositive = ['healthy', 'enabled', 'configured', 'up_to_date'].includes(value)
  return <span className={`developer-status-badge ${isPositive ? 'is-positive' : 'is-neutral'}`}>{value.replaceAll('_', ' ')}</span>
}

function SeverityBadge({ value }: { value: string }) {
  return <span className={`developer-severity-badge severity-${value}`}>{value}</span>
}
