import { useEffect, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { api } from '../api'
import type { StaffLeaveRequest, EmployeeSelfServicePage } from '../purchasingTypes'
import { EmptyState, ErrorState, LoadingState } from '../components/ui'
import { formatDateTime } from '../utils'
import './StaffLeaveRequestsPanel.css'

export function StaffLeaveRequestsPanel({
  token,
  notify,
  initialRequestId = null,
}: {
  token: string
  notify: (message: string) => void
  initialRequestId?: number | null
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState(initialRequestId ? '' : 'pending')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<EmployeeSelfServicePage<StaffLeaveRequest> | null>(null)
  const [selected, setSelected] = useState<StaffLeaveRequest | null>(null)
  const [comments, setComments] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const selectedId = selected?.id

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.staffLeaveRequests(token, {
      q: query.trim() || undefined,
      status: initialRequestId ? '' : status,
      page,
      id: initialRequestId ?? undefined,
    })
      .then((result) => {
        if (!active) return
        setData(result)
        const target = initialRequestId
          ? result.results.find((item) => item.id === initialRequestId)
          : null
        if (target) {
          setSelected(target)
          setComments(target.manager_comments)
        } else if (selectedId && !result.results.some((item) => item.id === selectedId)) {
          setSelected(null)
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Leave requests could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [initialRequestId, page, query, refreshKey, selectedId, status, token])

  const decide = async (decision: 'approved' | 'rejected' | 'more_info') => {
    if (!selected) return
    const labels = {
      approved: 'approve',
      rejected: 'reject',
      more_info: 'request more information for',
    }
    if (!window.confirm(`Are you sure you want to ${labels[decision]} this leave request?`)) return
    setBusy(true)
    setError('')
    try {
      await api.decideStaffLeaveRequest(token, selected.id, {
        status: decision,
        comments: comments.trim(),
      })
      notify(`Leave request ${decision.replace('_', ' ')}.`)
      setSelected(null)
      setComments('')
      setRefreshKey((value) => value + 1)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The leave request could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  const rows = data?.results ?? []
  const pages = data ? Math.max(1, Math.ceil(data.count / data.page_size)) : 1

  return (
    <div className="staff-requests-workspace">
      <section className="staff-panel">
        <div className="staff-panel-heading">
          <div>
            <span className="staff-eyebrow">EMPLOYEE SELF-SERVICE</span>
            <h2>Leave requests</h2>
          </div>
          <button type="button" className="button button-outline button-small" disabled={loading} onClick={() => setRefreshKey((value) => value + 1)}>Refresh</button>
        </div>
        <div className="staff-requests-filters">
          <label className="staff-requests-search">
            <Search size={15} />
            <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Search employee" aria-label="Search leave requests" />
          </label>
          <select aria-label="Leave request status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="more_info">More information</option>
          </select>
        </div>
        {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
        {loading ? <LoadingState label="Loading leave requests…" /> : rows.length ? (
          <>
            <div className="table-wrap">
              <table className="data-table staff-requests-table">
                <thead><tr><th>Employee</th><th>Department</th><th>Leave type</th><th>Dates</th><th>Submitted</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className={selected?.id === row.id ? 'staff-leave-selected' : ''}
                      tabIndex={0}
                      role="button"
                      aria-label={`Review ${row.employee} leave request`}
                      onClick={() => { setSelected(row); setComments(row.manager_comments) }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setSelected(row)
                          setComments(row.manager_comments)
                        }
                      }}
                    >
                      <td><strong>{row.employee}</strong></td>
                      <td>{row.department || '—'}</td>
                      <td>{row.leave_type.replace('_', ' ')}</td>
                      <td>{row.start_date} – {row.end_date}</td>
                      <td>{formatDateTime(row.submitted_at)}</td>
                      <td><span className={`self-service-status status-${row.status}`}>{row.status.replace('_', ' ')}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="staff-leave-pagination">
                <button type="button" className="button button-outline button-small" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                <span>Page {page} of {pages}</span>
                <button type="button" className="button button-outline button-small" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            )}
          </>
        ) : <EmptyState title="No leave requests" description="New employee requests will appear here for management review." />}
      </section>

      {selected && (
        <section className="staff-panel staff-leave-detail">
          <div className="staff-panel-heading">
            <div><span className="staff-eyebrow">REQUEST DETAILS</span><h2>{selected.employee}</h2></div>
            <button type="button" className="button button-outline button-small" aria-label="Close leave request details" onClick={() => setSelected(null)}><X size={15} /></button>
          </div>
          <dl>
            <div><dt>Department</dt><dd>{selected.department || '—'}</dd></div>
            <div><dt>Type</dt><dd>{selected.leave_type.replace('_', ' ')}</dd></div>
            <div><dt>Requested dates</dt><dd>{selected.start_date} – {selected.end_date}</dd></div>
            <div><dt>Submitted</dt><dd>{formatDateTime(selected.submitted_at)}</dd></div>
          </dl>
          <p className="staff-leave-reason">{selected.reason}</p>
          <label className="staff-leave-comments">
            <span>Management feedback</span>
            <textarea rows={3} maxLength={4000} value={comments} onChange={(event) => setComments(event.target.value)} />
          </label>
          {selected.status === 'pending' || selected.status === 'more_info' ? (
            <div className="staff-leave-actions">
              <button type="button" className="button button-primary" disabled={busy} onClick={() => void decide('approved')}><Check size={15} /> Approve</button>
              <button type="button" className="button button-outline" disabled={busy} onClick={() => void decide('more_info')}>Request information</button>
              <button type="button" className="button button-outline" disabled={busy} onClick={() => void decide('rejected')}><X size={15} /> Reject</button>
            </div>
          ) : <span className={`self-service-status status-${selected.status}`}>{selected.status.replace('_', ' ')}</span>}
        </section>
      )}
    </div>
  )
}
