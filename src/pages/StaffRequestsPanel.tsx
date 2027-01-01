import { useEffect, useState, type FormEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, Clock3, Eye, Search, X } from 'lucide-react'
import { api } from '../api'
import type {
  EmployeeSelfServicePage,
  EmployeeSelfServiceRequest,
} from '../purchasingTypes'
import { EmptyState, ErrorState, LoadingState } from '../components/ui'
import { formatUGX, todayDateInput } from '../utils'

type StaffRequestList = EmployeeSelfServicePage<EmployeeSelfServiceRequest> & {
  cash_accounts: Array<{ id: number; name: string; kind: string; balance_ugx: string }>
  advance_accounts: Array<{ id: number; code: string; name: string }>
  department_options: Array<{ id: number; name: string }>
}

const today = () => todayDateInput('Africa/Kampala')

const firstOfMonth = () => `${today().slice(0, 7)}-01`
const cash = (value: string | number) => formatUGX(Number(value) || 0)
const prettyDate = (value: string) => {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function StaffRequestsPanel({
  token,
  notify,
  initialRequestId = null,
}: {
  token: string
  notify: (message: string) => void
  initialRequestId?: number | null
}) {
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [list, setList] = useState<StaffRequestList | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(initialRequestId)
  const [selected, setSelected] = useState<EmployeeSelfServiceRequest | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [comments, setComments] = useState('')
  const [approvedAmount, setApprovedAmount] = useState('')
  const [repaymentAmount, setRepaymentAmount] = useState('')
  const [repaymentStart, setRepaymentStart] = useState(firstOfMonth)
  const [advanceAccountId, setAdvanceAccountId] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [cashAccountId, setCashAccountId] = useState('')
  const [paymentDate, setPaymentDate] = useState(today)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.staffEmployeeRequests(token, {
      q: query.trim() || undefined,
      type: typeFilter || undefined,
      status: statusFilter || undefined,
      department_id: departmentFilter || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
      page: pageNumber,
      id: initialRequestId ?? undefined,
    })
      .then((result) => {
        if (!active) return
        setList(result)
        if (!cashAccountId && result.cash_accounts.length) {
          setCashAccountId(String(result.cash_accounts[0].id))
        }
        if (!advanceAccountId && result.advance_accounts.length) {
          setAdvanceAccountId(String(result.advance_accounts[0].id))
        }
        if (initialRequestId) {
          setSelectedId(initialRequestId)
        } else if (!selectedId && result.results.length) {
          setSelectedId(result.results[0].id)
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error
          ? requestError.message
          : 'Could not load employee requests.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, query, typeFilter, statusFilter, departmentFilter, fromDate, toDate, pageNumber, refreshKey, initialRequestId])

  useEffect(() => {
    if (!initialRequestId) return
    setSelectedId(initialRequestId)
    setQuery('')
    setTypeFilter('')
    setStatusFilter('')
    setDepartmentFilter('')
    setFromDate('')
    setToDate('')
    setPageNumber(1)
  }, [initialRequestId])

  useEffect(() => {
    if (!selectedId) {
      setSelected(null)
      return
    }
    let active = true
    setDetailLoading(true)
    setDetailError('')
    api.staffEmployeeRequest(token, selectedId)
      .then((result) => {
        if (!active) return
        setSelected(result)
        setApprovedAmount(result.amount_requested_ugx)
        setPaymentAmount(String(Math.max(
          Number(result.amount_approved_ugx) - Number(result.amount_disbursed_ugx),
          0,
        )))
      })
      .catch((requestError: unknown) => {
        if (active) setDetailError(requestError instanceof Error
          ? requestError.message
          : 'Could not load request details.')
      })
      .finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [token, selectedId, refreshKey])

  const reload = () => setRefreshKey((value) => value + 1)

  const review = async () => {
    if (!selected || !window.confirm(`Move ${selected.reference} to Under Review?`)) return
    setSaving(true)
    setDetailError('')
    try {
      await api.reviewStaffEmployeeRequest(token, selected.id, comments)
      notify(`${selected.reference} moved to Under Review.`)
      reload()
    } catch (requestError) {
      setDetailError(requestError instanceof Error ? requestError.message : 'Could not update request status.')
    } finally { setSaving(false) }
  }

  const decide = async (action: 'approve' | 'reject') => {
    if (!selected) return
    const confirmation = action === 'approve'
      ? `Approve ${selected.reference} for ${cash(approvedAmount)}?`
      : `Reject ${selected.reference}?`
    if (!window.confirm(confirmation)) return
    setSaving(true)
    setDetailError('')
    try {
      await api.decideStaffEmployeeRequest(token, selected.id, action === 'reject'
        ? { action, comments: comments.trim() }
        : {
          action,
          approved_amount_ugx: approvedAmount,
          comments: comments.trim(),
          ...(selected.request_type === 'salary_advance' ? {
            repayment_per_period_ugx: repaymentAmount,
            repayment_start_period: repaymentStart,
            advance_account_id: Number(advanceAccountId),
          } : {}),
        })
      notify(`${selected.reference} ${action === 'approve' ? 'approved' : 'rejected'}.`)
      setComments('')
      reload()
    } catch (requestError) {
      setDetailError(requestError instanceof Error ? requestError.message : `Could not ${action} this request.`)
    } finally { setSaving(false) }
  }

  const disburse = async (event: FormEvent) => {
    event.preventDefault()
    if (!selected || !window.confirm(`Record payment of ${cash(paymentAmount)} for ${selected.reference}? This will post an accounting entry.`)) return
    setSaving(true)
    setDetailError('')
    try {
      const result = await api.disburseStaffEmployeeRequest(token, selected.id, {
        amount_ugx: paymentAmount,
        payment_date: paymentDate,
        cash_account_id: Number(cashAccountId),
        idempotency_key: crypto.randomUUID(),
      })
      notify(`Payment ${result.reference} recorded and posted to accounting.`)
      reload()
    } catch (requestError) {
      setDetailError(requestError instanceof Error ? requestError.message : 'Could not record payment.')
    } finally { setSaving(false) }
  }

  const rows = list?.results ?? []
  const pageCount = list ? Math.ceil(list.count / list.page_size) : 0

  return (
    <div className="staff-requests-workspace">
      <section className="staff-panel">
        <div className="staff-panel-heading">
          <div>
            <span className="staff-eyebrow">EMPLOYEE SELF-SERVICE</span>
            <h2>Staff requests</h2>
          </div>
          <button type="button" className="button button-outline button-small" disabled={loading} onClick={reload}>Refresh</button>
        </div>

        <form className="staff-requests-filters" onSubmit={(event) => { event.preventDefault(); setPageNumber(1); reload() }}>
          <label className="staff-requests-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search employee or reference" /></label>
          <select aria-label="Request type filter" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPageNumber(1) }}>
            <option value="">All request types</option><option value="salary_payment">Salary payment</option><option value="salary_advance">Salary advance</option>
          </select>
          <select aria-label="Request status filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPageNumber(1) }}>
            <option value="">All statuses</option>
            {['pending', 'under_review', 'approved', 'partially_approved', 'rejected', 'paid', 'cancelled'].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
          </select>
          <select aria-label="Department filter" value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setPageNumber(1) }}>
            <option value="">All departments</option>
            {(list?.department_options ?? []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
          <label><span>From</span><input aria-label="From date" type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPageNumber(1) }} /></label>
          <label><span>To</span><input aria-label="To date" type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); setPageNumber(1) }} /></label>
        </form>

        {error && <ErrorState message={error} retry={reload} />}
        {loading ? <LoadingState label="Loading staff requests…" /> : rows.length ? (
          <>
            <div className="table-wrap">
              <table className="data-table staff-requests-table">
                <thead><tr><th>Reference</th><th>Employee</th><th>Type</th><th>Submitted</th><th>Requested</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className={selectedId === row.id ? 'is-selected' : ''}>
                      <td><strong>{row.reference}</strong></td>
                      <td>{row.employee_name}<small>{row.employee_number} · {row.department || 'No department'}</small></td>
                      <td>{row.request_type === 'salary_payment' ? 'Salary payment' : 'Salary advance'}</td>
                      <td>{prettyDate(row.submitted_at)}</td>
                      <td>{cash(row.amount_requested_ugx)}</td>
                      <td><span className={`staff-request-badge ${row.status}`}>{row.status.replaceAll('_', ' ')}</span></td>
                      <td><button className="button button-outline button-small" type="button" onClick={() => setSelectedId(row.id)}><Eye size={13} /> Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && (
              <div className="staff-requests-pagination">
                <small>{list?.count} requests · page {pageNumber} of {pageCount}</small>
                <div>
                  <button className="button button-outline button-small" type="button" disabled={pageNumber <= 1} onClick={() => setPageNumber((value) => value - 1)}><ChevronLeft size={14} /> Previous</button>
                  <button className="button button-outline button-small" type="button" disabled={pageNumber >= pageCount} onClick={() => setPageNumber((value) => value + 1)}>Next <ChevronRight size={14} /></button>
                </div>
              </div>
            )}
          </>
        ) : <EmptyState title="No employee requests" description="Salary payment and advance requests will appear here when employees submit them." />}
      </section>

      <section className={`staff-panel staff-request-detail ${selectedId ? 'has-selection' : 'no-selection'}`}>
        {detailError && <ErrorState message={detailError} />}
        {detailLoading ? <LoadingState label="Loading request details…" /> : selected ? (
          <>
            <div className="staff-panel-heading">
              <div>
                <span className="staff-eyebrow">{selected.reference}</span>
                <h2>{selected.request_type === 'salary_payment' ? 'Salary payment request' : 'Salary advance request'}</h2>
                <p>{selected.employee_name} · {selected.employee_number} · {selected.department || 'No department'}</p>
              </div>
              <span className={`staff-request-badge ${selected.status}`}>{selected.status.replaceAll('_', ' ')}</span>
            </div>
            <div className="staff-request-facts">
              <div><small>Submitted</small><strong>{prettyDate(selected.submitted_at)}</strong></div>
              <div><small>Requested</small><strong>{cash(selected.amount_requested_ugx)}</strong></div>
              <div><small>Approved</small><strong>{cash(selected.amount_approved_ugx)}</strong></div>
              <div><small>Paid</small><strong>{cash(selected.amount_disbursed_ugx)}</strong></div>
              {selected.payroll_period && <div><small>Payroll period</small><strong>{selected.payroll_period}</strong></div>}
            </div>
            <div className="staff-request-reason"><small>Reason · {selected.reason.replaceAll('_', ' ')}</small><p>{selected.message || 'No additional explanation provided.'}</p></div>
            {selected.management_comments && <div className="staff-request-comments"><strong>Latest management comments</strong><p>{selected.management_comments}</p></div>}

            {selected.employee_context && (
              <section className="staff-request-context">
                <h3>Relevant payroll and attendance</h3>
                {selected.employee_context.payroll ? (
                  <div className="staff-request-context-pay">
                    <span>{selected.employee_context.payroll.period} · {selected.employee_context.payroll.status}</span>
                    <span>Basic {cash(selected.employee_context.payroll.basic_salary_ugx)}</span>
                    <span>Net {cash(selected.employee_context.payroll.net_salary_ugx)}</span>
                    <span>Paid {cash(selected.employee_context.payroll.paid_ugx)}</span>
                    <span>Outstanding {cash(selected.employee_context.payroll.outstanding_ugx)}</span>
                  </div>
                ) : <p>No approved payroll is linked to this request.</p>}
                {selected.employee_context.attendance.length > 0 && (
                  <div className="staff-request-attendance">
                    {selected.employee_context.attendance.map((row) => (
                      <span key={row.date}>{prettyDate(row.date)} · {row.status.replaceAll('_', ' ')} · {row.worked_hours} h</span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {selected.history.length > 0 && (
              <section className="staff-request-context">
                <h3>Request history</h3>
                <div className="staff-request-timeline">
                  {selected.history.map((event) => (
                    <div key={event.id}>
                      <span><Clock3 size={12} /> {event.action.replaceAll('_', ' ')}</span>
                      <small>{prettyDate(event.created_at)} · {event.actor}{event.comments ? ` · ${event.comments}` : ''}</small>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <label className="staff-request-comment-field">
              <span>Management comments</span>
              <textarea rows={2} maxLength={4000} value={comments} onChange={(event) => setComments(event.target.value)} placeholder="Add a review note, decision reason or payment reference." />
            </label>

            {selected.status === 'pending' && (
              <button type="button" className="button button-outline" disabled={saving} onClick={() => void review()}>
                <Clock3 size={14} /> {saving ? 'Updating…' : 'Move to Under Review'}
              </button>
            )}

            {['pending', 'under_review'].includes(selected.status) && (
              <form className="staff-request-action-form" onSubmit={(event) => { event.preventDefault(); void decide('approve') }}>
                <h3>Decision</h3>
                <label><span>Approved amount (UGX)</span><input required type="number" min="0.01" step="0.01" max={selected.amount_requested_ugx} value={approvedAmount} onChange={(event) => setApprovedAmount(event.target.value)} /></label>
                {selected.request_type === 'salary_advance' && (
                  <>
                    <label><span>Repayment per payroll period (UGX)</span><input required type="number" min="0.01" step="0.01" max={approvedAmount || undefined} value={repaymentAmount} onChange={(event) => setRepaymentAmount(event.target.value)} /></label>
                    <label><span>First repayment period</span><input required type="date" value={repaymentStart} onChange={(event) => setRepaymentStart(event.target.value)} /></label>
                    <label><span>Employee advance asset account</span><select required value={advanceAccountId} onChange={(event) => setAdvanceAccountId(event.target.value)}><option value="">Select asset account</option>{list?.advance_accounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label>
                  </>
                )}
                <div className="staff-request-action-buttons">
                  <button type="submit" className="button button-primary" disabled={saving}><Check size={14} /> Approve</button>
                  <button type="button" className="button button-outline staff-request-reject" disabled={saving} onClick={() => void decide('reject')}><X size={14} /> Reject</button>
                </div>
              </form>
            )}

            {['approved', 'partially_approved'].includes(selected.status) && (
              <form className="staff-request-action-form" onSubmit={(event) => void disburse(event)}>
                <h3>Record actual payment</h3>
                <p>Saving this will create a cash transaction and balanced journal entry. Approval alone does not disburse funds.</p>
                <label><span>Amount to pay (UGX)</span><input required type="number" min="0.01" step="0.01" max={Math.max(Number(selected.amount_approved_ugx) - Number(selected.amount_disbursed_ugx), 0)} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></label>
                <label><span>Payment date</span><input required type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></label>
                <label><span>Pay from</span><select required value={cashAccountId} onChange={(event) => setCashAccountId(event.target.value)}><option value="">Select cash, bank or mobile money</option>{list?.cash_accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · balance {cash(account.balance_ugx)}</option>)}</select></label>
                <button type="submit" className="button button-primary" disabled={saving || !cashAccountId}><Check size={14} /> {saving ? 'Recording…' : 'Record payment'}</button>
              </form>
            )}
          </>
        ) : (
          <EmptyState title="Select a staff request" description="Open a request to review the employee’s details, payroll context and history." />
        )}
      </section>
    </div>
  )
}
