import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, RefreshCw, Shield, XCircle } from 'lucide-react'
import { api } from '../api'
import type { DeveloperSecurityOverview } from '../developerTypes'
import { formatDateTime } from '../utils'
import './DeveloperSecurityPanel.css'

export function DeveloperSecurityPanel({ token }: { token: string }) {
  const [overview, setOverview] = useState<DeveloperSecurityOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [busySession, setBusySession] = useState('')
  const [settingAccess, setSettingAccess] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setOverview(await api.developerSecurityOverview(token))
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Security oversight data is unavailable.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    let active = true
    void api.developerSecurityOverview(token).then((result) => {
      if (active) setOverview(result)
    }).catch((cause: unknown) => {
      if (active) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Security oversight data is unavailable.',
        )
      }
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => {
      active = false
    }
  }, [token])

  const revokeSession = async (sessionReference: string) => {
    if (!window.confirm('Revoke this Developer Diagnostics session now?')) return
    setBusySession(sessionReference)
    setError('')
    try {
      await api.revokeDeveloperSession(token, sessionReference)
      await refresh()
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The session could not be revoked.')
    } finally {
      setBusySession('')
    }
  }

  const changeAccess = async () => {
    if (!overview) return
    const enabled = overview.environment_enabled && !overview.access_enabled
    if (
      !enabled
      && !window.confirm(
        'Disable Developer Diagnostics and revoke every active developer session?',
      )
    ) return
    setSettingAccess(true)
    setError('')
    try {
      await api.setDeveloperAccess(token, enabled)
      await refresh()
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Developer access could not be changed.')
    } finally {
      setSettingAccess(false)
    }
  }

  if (loading && !overview) return <p className="developer-security-message">Loading privileged-access oversight…</p>

  return (
    <section className="developer-security-panel">
      {error && <div className="developer-security-error" role="alert">{error}</div>}
      {!overview ? (
        <p className="developer-security-message">Security oversight data could not be loaded.</p>
      ) : (
        <>
          <div className="developer-security-summary">
            <article>
              <span>Developer access</span>
              <div className="developer-access-control">
                <strong className={overview.access_enabled ? 'enabled' : 'disabled'}>
                  {overview.access_enabled ? 'Enabled' : 'Disabled'}
                </strong>
                <button
                  type="button"
                  className={overview.access_enabled ? 'disable-access' : 'enable-access'}
                  disabled={settingAccess}
                  onClick={() => void changeAccess()}
                >
                  {settingAccess
                    ? 'Updating…'
                    : overview.access_enabled
                      ? 'Disable access'
                      : overview.environment_enabled
                        ? 'Enable access'
                        : 'Revoke sessions'}
                </button>
              </div>
            </article>
            <article>
              <span>Session lifetime</span>
              <strong>{Math.round(overview.session_ttl_seconds / 60)} minutes</strong>
            </article>
            <article>
              <span>Audit chain</span>
              <strong className={overview.integrity.verified ? 'enabled' : 'disabled'}>
                {overview.integrity.verified ? 'Verified' : 'Integrity alert'}
              </strong>
            </article>
          </div>
          {overview.identity && (
            <div className="developer-security-identity">
              <span>Environment-configured identity · security administrators only</span>
              <strong>{overview.identity.username} · {overview.identity.email}</strong>
            </div>
          )}

          <div className="developer-security-callout">
            <Shield size={18} />
            <p>
              This privileged account has no staff or employee record. For immediate global
              revocation, set <code>DEVELOPER_ACCESS_ENABLED=False</code> in Render and restart
              the backend. Every login, session revocation, and technical access is audited.
            </p>
          </div>

          <section className="developer-security-section">
            <div className="developer-security-heading">
              <div><h3>Active diagnostics sessions</h3><p>Revoke a session to block its token immediately.</p></div>
              <button
                type="button"
                onClick={() => {
                  setLoading(true)
                  setError('')
                  void refresh()
                }}
                disabled={loading}
              >
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
            {overview.sessions.length ? (
              <div className="developer-security-table-wrap">
                <table className="developer-security-table">
                  <thead><tr><th>Session</th><th>Started</th><th>Last activity</th><th>Expires</th><th>IP</th><th /></tr></thead>
                  <tbody>
                    {overview.sessions.map((session) => (
                      <tr key={session.session_reference}>
                        <td><code>{session.session_reference}</code><small>{session.user_agent || 'Unknown browser'}</small></td>
                        <td>{formatDateTime(session.created_at)}</td>
                        <td>{formatDateTime(session.last_seen_at)}</td>
                        <td>{formatDateTime(session.expires_at)}</td>
                        <td>{session.ip_address ?? '—'}</td>
                        <td>
                          <button
                            className="developer-session-revoke"
                            type="button"
                            disabled={busySession === session.session_reference}
                            onClick={() => void revokeSession(session.session_reference)}
                          >
                            {busySession === session.session_reference ? 'Revoking…' : 'Revoke'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="developer-security-empty">No active Developer Diagnostics sessions.</p>}
          </section>

          <section className="developer-security-section">
            <div className="developer-security-heading">
              <div>
                <h3>Privileged-access audit log</h3>
                <p>{overview.integrity.events_checked} events checked; records are append-only and hash chained.</p>
              </div>
              {overview.integrity.verified
                ? <span className="developer-integrity-status verified"><CheckCircle2 size={15} /> Chain verified</span>
                : <span className="developer-integrity-status failed"><XCircle size={15} /> Integrity failure</span>}
            </div>
            {!overview.events.length ? (
              <p className="developer-security-empty">No privileged-access events recorded yet.</p>
            ) : (
              <div className="developer-security-table-wrap">
                <table className="developer-security-table">
                  <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Result</th><th>Session</th><th>IP</th></tr></thead>
                  <tbody>
                    {overview.events.map((event) => (
                      <tr key={event.id}>
                        <td>{formatDateTime(event.occurred_at)}</td>
                        <td>{event.actor_type}{event.actor ? <small>{event.actor}</small> : null}</td>
                        <td>{event.action.replaceAll('_', ' ')}</td>
                        <td>{event.result.replaceAll('_', ' ')}</td>
                        <td><code>{event.session_reference ?? '—'}</code></td>
                        <td>{event.ip_address ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {!overview.integrity.verified && (
            <div className="developer-security-error">
              <AlertTriangle size={16} /> Audit integrity verification failed. Follow the
              organization’s security incident process.
            </div>
          )}
        </>
      )}
    </section>
  )
}
