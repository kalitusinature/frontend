export interface DeveloperLoginResponse {
  token: string
  role: 'developer'
  expires_at: string
}

export interface DeveloperSessionInfo {
  role: 'developer'
  expires_at: string
  session_reference: string
}

export interface DeveloperDiagnosticEvent {
  id: number
  occurred_at: string
  source: 'api' | 'backend' | 'frontend' | 'database'
  severity: 'info' | 'warning' | 'error' | 'critical'
  status: 'open' | 'resolved'
  module: string
  endpoint: string
  method: string
  status_code: number | null
  request_id: string
  duration_ms: number | null
  message: string
}

export interface DeveloperDiagnosticEventDetail extends DeveloperDiagnosticEvent {
  stack_trace: string
  metadata: Record<string, unknown>
  ip_address: string | null
  user_agent: string
}

export interface DeveloperHealth {
  backend: { status: string; uptime_seconds: number }
  api: { status: string; version: string }
  database: {
    status: string
    response_time_ms: number | null
    migration_status: string
    pending_migrations: string[]
  }
  authentication: {
    staff_authentication: string
    developer_access: string
    developer_session_ttl_seconds: number
  }
  background_tasks: { status: string; detail: string }
  integrations: Record<string, string>
  recent_failures: DeveloperDiagnosticEvent[]
}

export interface DeveloperApiEndpoint {
  path: string
  name: string
  view: string
  methods: string[]
}

export interface DeveloperDatabaseDiagnostics {
  connection: string
  response_time_ms: number | null
  migration_status: string
  pending_migrations: string[]
  failed_operations: DeveloperDiagnosticEvent[]
  query_performance: {
    window_minutes: number
    slow_query_requests: number
    queries_observed: number
    slow_queries_observed: number
    maximum_query_duration_ms: number
  }
  query_details: string
}

export interface DeveloperConfiguration {
  debug_mode: boolean
  developer_access: string
  session_ttl_seconds: number
  configured_integrations: Record<string, boolean>
  secret_values: string
}

export interface DeveloperSecuritySession {
  session_reference: string
  created_at: string
  last_seen_at: string
  expires_at: string
  ip_address: string | null
  user_agent: string
}

export interface DeveloperSecurityEvent {
  id: number
  occurred_at: string
  actor_type: string
  actor: string
  action: string
  result: string
  session_reference: string | null
  request_id: string
  ip_address: string | null
  user_agent: string
  details: Record<string, unknown>
  event_hash: string
}

export interface DeveloperSecurityOverview {
  access_enabled: boolean
  environment_enabled: boolean
  identity: { username: string; email: string } | null
  session_ttl_seconds: number
  sessions: DeveloperSecuritySession[]
  events: DeveloperSecurityEvent[]
  integrity: { verified: boolean; events_checked: number }
}
