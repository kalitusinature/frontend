import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileClock,
  HandCoins,
  History,
  Wallet,
} from 'lucide-react'
import { api } from '../api'
import type {
  EmployeeAttendanceRecord,
  EmployeeRequestStatus,
  EmployeeSalaryData,
  EmployeeSelfServiceOverviewData,
  EmployeeSelfServicePage,
  EmployeeSelfServiceRequest,
  StaffLeaveRequest,
} from '../purchasingTypes'
import { EmptyState, ErrorState, LoadingState, PageHeading } from '../components/ui'
import { formatTime, formatUGX, todayDateInput } from '../utils'
import './EmployeeSelfServicePage.css'

type SelfServiceTab =
  | 'overview'
  | 'attendance'
  | 'salary'
  | 'payment'
  | 'advance'
  | 'leave'
  | 'requests'

const tabs: Array<{ id: SelfServiceTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'attendance', label: 'My Attendance' },
  { id: 'salary', label: 'My Salary' },
  { id: 'payment', label: 'Request Payment' },
  { id: 'advance', label: 'Request Advance' },
  { id: 'leave', label: 'Request Leave' },
  { id: 'requests', label: 'My Requests' },
]

const advanceReasons = [
  { value: 'medical_expenses', label: 'Medical expenses' },
  { value: 'school_fees', label: 'School fees' },
  { value: 'family_emergency', label: 'Family emergency' },
  { value: 'personal_financial_difficulties', label: 'Personal financial difficulties' },
  { value: 'other', label: 'Other' },
]

const activeRequestStatuses: EmployeeRequestStatus[] = [
  'pending',
  'under_review',
  'approved',
  'partially_approved',
]

const currentMonth = () => todayDateInput('Africa/Kampala').slice(0, 7)

const formatDate = (value: string) => {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

const attendanceTime = (value: string) => value ? formatTime(value) : '—'

const statusLabel = (status: string) => status.replaceAll('_', ' ')

const money = (value: string | number) => formatUGX(Number(value) || 0)

export function EmployeeSelfServicePage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [tab, setTab] = useState<SelfServiceTab>('overview')
  const [overview, setOverview] = useState<EmployeeSelfServiceOverviewData | null>(null)
  const [salary, setSalary] = useState<EmployeeSalaryData | null>(null)
  const [requestsPage, setRequestsPage] = useState<EmployeeSelfServicePage<EmployeeSelfServiceRequest> | null>(null)
  const [leaveRequestsPage, setLeaveRequestsPage] = useState<EmployeeSelfServicePage<StaffLeaveRequest> | null>(null)
  const [attendancePage, setAttendancePage] = useState<EmployeeSelfServicePage<EmployeeAttendanceRecord> | null>(null)
  const [attendanceMonth, setAttendanceMonth] = useState(currentMonth)
  const [attendancePageNumber, setAttendancePageNumber] = useState(1)
  const [requestPageNumber, setRequestPageNumber] = useState(1)
  const [loading, setLoading] = useState(true)
  const [attendanceLoading, setAttendanceLoading] = useState(false)
  const [error, setError] = useState('')
  const [attendanceError, setAttendanceError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [selectedRequest, setSelectedRequest] = useState<number | null>(null)
  const [selectedPayroll, setSelectedPayroll] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentReason, setPaymentReason] = useState('')
  const [advanceAmount, setAdvanceAmount] = useState('')
  const [advanceReason, setAdvanceReason] = useState('')
  const [advanceMessage, setAdvanceMessage] = useState('')
  const [leaveRequest, setLeaveRequest] = useState({
    leave_type: 'annual' as StaffLeaveRequest['leave_type'],
    start_date: todayDateInput('Africa/Kampala'),
    end_date: todayDateInput('Africa/Kampala'),
    reason: '',
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      api.employeeSelfServiceOverview(token),
      api.employeeSelfServiceSalary(token),
      api.employeeSelfServiceRequests(token, requestPageNumber),
      api.employeeSelfServiceLeaveRequests(token),
    ])
      .then(([overviewData, salaryData, requestData, leaveData]) => {
        if (!active) return
        setOverview(overviewData)
        setSalary(salaryData)
        setRequestsPage(requestData)
        setLeaveRequestsPage(leaveData)
        setError('')
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Could not load your employee records.')
        }
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, refreshKey, requestPageNumber])

  useEffect(() => {
    if (tab !== 'attendance') return
    let active = true
    setAttendanceLoading(true)
    setAttendanceError('')
    api.employeeSelfServiceAttendance(token, attendanceMonth, attendancePageNumber)
      .then((result) => { if (active) setAttendancePage(result) })
      .catch((requestError: unknown) => {
        if (active) setAttendanceError(requestError instanceof Error
          ? requestError.message
          : 'Could not load your attendance history.')
      })
      .finally(() => { if (active) setAttendanceLoading(false) })
    return () => { active = false }
  }, [token, tab, attendanceMonth, attendancePageNumber, refreshKey])

  const refresh = () => setRefreshKey((value) => value + 1)

  const activePayrollRequests = useMemo(
    () => new Set((requestsPage?.results ?? [])
      .filter((request) => request.request_type === 'salary_payment'
        && activeRequestStatuses.includes(request.status))
      .map((request) => request.payroll_id)),
    [requestsPage],
  )

  const selectedPayrollRow = salary?.payrolls.find(
    (payroll) => String(payroll.payroll_id) === selectedPayroll,
  )

  const submitRequest = async (event: FormEvent, type: 'payment' | 'advance') => {
    event.preventDefault()
    if (type === 'payment' && selectedPayrollRow) {
      if (!window.confirm(`Submit a salary payment request for ${money(paymentAmount)} for ${selectedPayrollRow.period}?`)) return
    } else if (type === 'advance') {
      if (!window.confirm(`Submit a salary advance request for ${money(advanceAmount)}?`)) return
    }

    setSubmitting(true)
    setError('')
    try {
      const input = type === 'payment'
        ? {
          request_type: 'salary_payment',
          payroll_id: Number(selectedPayroll),
          amount_requested_ugx: paymentAmount,
          reason: paymentReason.trim(),
          message: '',
        }
        : {
          request_type: 'salary_advance',
          amount_requested_ugx: advanceAmount,
          reason: advanceReason,
          message: advanceMessage.trim(),
        }
      const created = await api.submitEmployeeSelfServiceRequest(token, input)
      setSelectedRequest(created.id)
      setPaymentAmount('')
      setPaymentReason('')
      setAdvanceAmount('')
      setAdvanceReason('')
      setAdvanceMessage('')
      setTab('requests')
      refresh()
      notify(`Request ${created.reference} submitted for management review.`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not submit your request.')
    } finally {
      setSubmitting(false)
    }
  }

  const submitLeaveRequest = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const created = await api.submitEmployeeLeaveRequest(token, leaveRequest)
      setLeaveRequest((current) => ({ ...current, reason: '' }))
      refresh()
      notify(`Leave request submitted for ${formatDate(created.start_date)} – ${formatDate(created.end_date)}.`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not submit your leave request.')
    } finally {
      setSubmitting(false)
    }
  }

  const cancelRequest = async (request: EmployeeSelfServiceRequest) => {
    if (!window.confirm(`Cancel request ${request.reference}?`)) return
    try {
      await api.cancelEmployeeSelfServiceRequest(token, request.id)
      notify(`Request ${request.reference} cancelled.`)
      refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not cancel this request.')
    }
  }

  const attendanceTotals = attendancePage?.monthly_totals
  const payrolls = salary?.payrolls ?? []
  const requests = requestsPage?.results ?? []
  const leaveRequests = leaveRequestsPage?.results ?? []
  const attendance = attendancePage?.results ?? []
  const profileLinkRequired = !overview
    && error.toLowerCase().includes('not linked to an active employee record')

  if (profileLinkRequired) {
    return (
      <div className="self-service-page">
        <PageHeading
          eyebrow="YOUR WORKSPACE"
          title="Employee Self-Service"
          description="View your attendance and pay records, and send requests directly to management."
        />
        <section className="self-service-link-required" role="alert">
          <AlertTriangle size={22} aria-hidden="true" />
          <div className="self-service-link-required-copy">
            <span className="self-service-eyebrow">PROFILE SETUP REQUIRED</span>
            <h2>Employee profile not connected</h2>
            <p>{error}</p>
            <p>
              Ask a superuser to open Staff Management, edit your employee record,
              confirm it is active, and select this login under “Existing staff login”.
              Your attendance and pay records will load after the account is linked.
            </p>
          </div>
          <button
            type="button"
            className="button button-outline"
            disabled={loading}
            onClick={refresh}
          >
            {loading ? 'Checking employee profile…' : 'I’ve been linked — try again'}
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="self-service-page">
      <PageHeading
        eyebrow="YOUR WORKSPACE"
        title="Employee Self-Service"
        description="View your attendance and pay records, and send requests directly to management."
      />

      <nav className="self-service-tabs" aria-label="Employee self-service sections">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {error && <ErrorState message={error} retry={refresh} />}
      {loading && !overview ? <LoadingState label="Loading your employee workspace…" /> : (
        <>
          {tab === 'overview' && overview && (
            <section className="self-service-content" role="tabpanel">
              <article className="self-service-profile">
                <div className="self-service-avatar">
                  <span>{overview.employee.name.trim().slice(0, 1).toUpperCase() || 'E'}</span>
                  {overview.employee.profile_photo_url && (
                    <img
                      src={overview.employee.profile_photo_url}
                      alt={`${overview.employee.name} profile`}
                      onError={(event) => { event.currentTarget.style.display = 'none' }}
                    />
                  )}
                </div>
                <div className="self-service-profile-copy">
                  <span className="self-service-eyebrow">EMPLOYEE PROFILE</span>
                  <h2>{overview.employee.name}</h2>
                  <p>
                    {overview.employee.position || 'Position not set'}
                    {overview.employee.department ? ` · ${overview.employee.department}` : ''}
                  </p>
                  <small>{overview.employee.employee_number} · {overview.employee.employment_type}</small>
                </div>
                <div className="self-service-profile-pay">
                  <small>{overview.current_pay.pay_basis === 'daily' ? 'Agreed daily rate' : 'Current basic salary'}</small>
                  <strong>{money(overview.current_pay.pay_basis === 'daily'
                    ? overview.current_pay.daily_rate_ugx
                    : overview.current_pay.basic_salary_ugx)}</strong>
                  <span>{overview.current_pay.pay_basis === 'daily' ? 'per workday' : 'per month'}</span>
                </div>
              </article>

              <div className="self-service-metrics">
                <MetricCard label="Days worked this month" value={overview.attendance_summary.days_worked} icon={<CalendarDays size={17} />} />
                <MetricCard label="Days absent" value={overview.attendance_summary.days_absent} icon={<ArrowDownLeft size={17} />} tone="warning" />
                <MetricCard label="Days late" value={overview.attendance_summary.days_late} icon={<Clock3 size={17} />} tone="warning" />
                <MetricCard label="Approved leave days" value={overview.attendance_summary.approved_leave_days} icon={<FileClock size={17} />} />
                <MetricCard label="Salary status" value={statusLabel(overview.salary_status)} icon={<Wallet size={17} />} />
                <MetricCard label="Outstanding salary" value={money(overview.outstanding_salary_ugx)} icon={<ArrowUpRight size={17} />} tone="highlight" />
                <MetricCard label="Pending payment requests" value={overview.pending_payment_requests} icon={<HandCoins size={17} />} />
                <MetricCard label="Pending advance requests" value={overview.pending_advance_requests} icon={<History size={17} />} />
              </div>

              <div className="self-service-overview-grid">
                <section className="self-service-panel">
                  <PanelHeading title="Attendance this month" detail={overview.attendance_summary.month} />
                  {overview.attendance_summary.daily.length ? (
                    <div className="self-service-attendance-chart" aria-label="Daily attendance summary">
                      {overview.attendance_summary.daily.map((day) => (
                        <div key={day.date} title={`${formatDate(day.date)} · ${statusLabel(day.status)} · ${day.worked_hours} hours`}>
                          <span className={`self-service-chart-bar status-${day.status}`} style={{ height: `${Math.max(8, Math.min(100, Number(day.worked_hours) / 8 * 100))}%` }} />
                          <small>{Number(day.date.slice(-2))}</small>
                        </div>
                      ))}
                    </div>
                  ) : <EmptyState title="No attendance recorded" description="Your monthly attendance will appear here after it is marked by management." />}
                </section>
                <section className="self-service-panel">
                  <PanelHeading title="Recent payment and request activity" detail="Latest updates" />
                  {overview.recent_activity.length ? (
                    <div className="self-service-activity">
                      {overview.recent_activity.map((activity, index) => (
                        <div className="self-service-activity-row" key={`${activity.reference}-${activity.type}-${index}`}>
                          <span className={`self-service-activity-icon ${activity.type}`}>
                            {activity.type === 'payment' ? <ArrowDownLeft size={15} /> : <FileClock size={15} />}
                          </span>
                          <div>
                            <strong>{activity.description}</strong>
                            <small>{activity.reference} · {formatDate(activity.date)}</small>
                          </div>
                          <div className="self-service-activity-amount">
                            <strong>{money(activity.amount_ugx)}</strong>
                            <StatusBadge status={activity.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <EmptyState title="No recent activity" description="Your submitted requests and salary payments will show here." />}
                </section>
              </div>
            </section>
          )}

          {tab === 'attendance' && (
            <section className="self-service-content" role="tabpanel">
              <div className="self-service-panel self-service-attendance-panel">
                <div className="self-service-panel-toolbar">
                  <PanelHeading title="My attendance" detail="Your records are read-only. Contact management if a correction is needed." />
                  <input
                    aria-label="Attendance month"
                    type="month"
                    value={attendanceMonth}
                    onChange={(event) => {
                      setAttendanceMonth(event.target.value)
                      setAttendancePageNumber(1)
                    }}
                  />
                </div>
                {attendanceError && <ErrorState message={attendanceError} retry={refresh} />}
                <div className="self-service-mini-metrics">
                  <MiniMetric label="Worked days" value={attendanceTotals?.days_worked ?? '—'} />
                  <MiniMetric label="Absent" value={attendanceTotals?.days_absent ?? '—'} />
                  <MiniMetric label="Late" value={attendanceTotals?.days_late ?? '—'} />
                  <MiniMetric label="On leave" value={attendanceTotals?.leave_days ?? '—'} />
                  <MiniMetric label="Hours" value={attendanceTotals?.hours_worked ?? '—'} />
                </div>
                {attendanceLoading ? <LoadingState label="Loading attendance…" /> : attendance.length ? (
                  <>
                    <div className="table-wrap">
                      <table className="data-table self-service-table">
                        <thead><tr><th>Date</th><th>Check-in</th><th>Check-out</th><th>Status</th><th>Hours</th><th>Notes</th></tr></thead>
                        <tbody>
                          {attendance.map((record) => (
                            <tr key={record.id}>
                              <td>{formatDate(record.date)}</td>
                              <td>{attendanceTime(record.check_in_time)}</td>
                              <td>{attendanceTime(record.check_out_time)}</td>
                              <td><StatusBadge status={record.status} /></td>
                              <td>{record.worked_hours}</td>
                              <td>{record.note || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <Pagination page={attendancePage} onPage={setAttendancePageNumber} />
                  </>
                ) : !attendanceLoading && (
                  <EmptyState title="No attendance for this month" description="Attendance records appear here after an authorized manager marks them." />
                )}
              </div>
            </section>
          )}

          {tab === 'salary' && salary && (
            <section className="self-service-content" role="tabpanel">
              <div className="self-service-profile-pay salary-current-pay">
                <small>{salary.current_pay.pay_basis === 'daily' ? 'Agreed daily rate' : 'Current basic salary'}</small>
                <strong>{money(salary.current_pay.pay_basis === 'daily'
                  ? salary.current_pay.daily_rate_ugx
                  : salary.current_pay.basic_salary_ugx)}</strong>
                <span>{salary.current_pay.pay_basis === 'daily' ? 'per workday' : 'per month'}</span>
              </div>
              <section className="self-service-panel">
                <PanelHeading title="Payroll history" detail="Amounts come from approved payroll records and recorded payments." />
                {payrolls.length ? (
                  <div className="table-wrap">
                    <table className="data-table self-service-table">
                      <thead><tr><th>Salary period</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Advance repayment</th><th>Net salary</th><th>Paid</th><th>Outstanding</th><th>Status</th><th>Payment date</th></tr></thead>
                      <tbody>
                        {payrolls.map((row) => (
                          <tr key={row.payroll_id}>
                            <td><strong>{row.period}</strong><small>{formatDate(row.start_date)} – {formatDate(row.end_date)}</small></td>
                            <td>{money(row.basic_salary_ugx)}</td>
                            <td>{money(row.allowances_ugx)}</td>
                            <td>{money(Number(row.deductions_ugx) + Number(row.paye_ugx) + Number(row.nssf_ugx))}</td>
                            <td>{money(row.advance_repayment_ugx)}</td>
                            <td><strong>{money(row.net_salary_ugx)}</strong></td>
                            <td>{money(row.paid_ugx)}</td>
                            <td>{money(row.outstanding_ugx)}</td>
                            <td><StatusBadge status={row.status} /></td>
                            <td>{row.payment_date ? formatDate(row.payment_date) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <EmptyState title="No approved payroll yet" description="Your salary details will appear here after a payroll period is approved." />}
              </section>
            </section>
          )}

          {tab === 'payment' && salary && (
            <section className="self-service-content self-service-form-layout" role="tabpanel">
              <section className="self-service-panel self-service-form-panel">
                <PanelHeading title="Request outstanding salary" detail="This submits a request for review. It does not create or issue a payment." />
                <form className="self-service-form" onSubmit={(event) => void submitRequest(event, 'payment')}>
                  <label>
                    <span>Salary period</span>
                    <select required value={selectedPayroll} onChange={(event) => { setSelectedPayroll(event.target.value); setPaymentAmount('') }}>
                      <option value="">Select an unpaid approved period</option>
                      {payrolls.filter((row) => Number(row.outstanding_ugx) > 0).map((row) => (
                        <option key={row.payroll_id} value={row.payroll_id} disabled={activePayrollRequests.has(row.payroll_id)}>
                          {row.period} · outstanding {money(row.outstanding_ugx)}{activePayrollRequests.has(row.payroll_id) ? ' · request already in progress' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedPayrollRow && (
                    <div className="self-service-balance-note">
                      Outstanding balance for {selectedPayrollRow.period}: <strong>{money(selectedPayrollRow.outstanding_ugx)}</strong>
                    </div>
                  )}
                  <label>
                    <span>Amount requested (UGX)</span>
                    <input required type="number" min="0.01" step="0.01" max={selectedPayrollRow?.outstanding_ugx ?? undefined} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} />
                  </label>
                  <label>
                    <span>Reason / message</span>
                    <textarea required rows={4} maxLength={4000} value={paymentReason} onChange={(event) => setPaymentReason(event.target.value)} placeholder="Explain why you are requesting this salary payment." />
                  </label>
                  <button className="button button-primary" type="submit" disabled={submitting || !selectedPayrollRow || activePayrollRequests.has(selectedPayrollRow?.payroll_id ?? -1)}>
                    {submitting ? 'Submitting…' : 'Submit payment request'}
                  </button>
                </form>
              </section>
              <aside className="self-service-help-card">
                <Wallet size={20} />
                <h3>What happens next?</h3>
                <p>Management will review your request against your approved payroll balance. Any approval is separate from the actual payment, which will appear in your salary history when recorded.</p>
              </aside>
            </section>
          )}

          {tab === 'advance' && (
            <section className="self-service-content self-service-form-layout" role="tabpanel">
              <section className="self-service-panel self-service-form-panel">
                <PanelHeading title="Request a salary advance" detail="Advance requests are reviewed by management and are not approved automatically." />
                <form className="self-service-form" onSubmit={(event) => void submitRequest(event, 'advance')}>
                  <label>
                    <span>Amount requested (UGX)</span>
                    <input required type="number" min="0.01" step="0.01" value={advanceAmount} onChange={(event) => setAdvanceAmount(event.target.value)} />
                  </label>
                  <label>
                    <span>Reason</span>
                    <select required value={advanceReason} onChange={(event) => setAdvanceReason(event.target.value)}>
                      <option value="">Choose a reason</option>
                      {advanceReasons.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Additional explanation (optional)</span>
                    <textarea rows={4} maxLength={4000} value={advanceMessage} onChange={(event) => setAdvanceMessage(event.target.value)} placeholder="Add any useful context for management." />
                  </label>
                  <button className="button button-primary" type="submit" disabled={submitting}>
                    {submitting ? 'Submitting…' : 'Submit advance request'}
                  </button>
                </form>
              </section>
              <aside className="self-service-help-card">
                <HandCoins size={20} />
                <h3>Repayment is agreed first</h3>
                <p>If approved, management records the repayment amount and start payroll period. Deductions begin only after the advance is actually paid and the approved schedule is in place.</p>
              </aside>
            </section>
          )}

          {tab === 'leave' && (
            <section className="self-service-content self-service-form-layout" role="tabpanel">
              <section className="self-service-panel self-service-form-panel">
                <PanelHeading title="Request time off" detail="Your request will be sent to authorized management for review." />
                <form className="self-service-form" onSubmit={(event) => void submitLeaveRequest(event)}>
                  <label>
                    <span>Leave type</span>
                    <select
                      value={leaveRequest.leave_type}
                      onChange={(event) => setLeaveRequest({ ...leaveRequest, leave_type: event.target.value as StaffLeaveRequest['leave_type'] })}
                    >
                      <option value="annual">Annual leave</option>
                      <option value="sick">Sick leave</option>
                      <option value="unpaid">Unpaid leave</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <div className="self-service-form-row">
                    <label>
                      <span>Start date</span>
                      <input
                        type="date"
                        required
                        min={todayDateInput('Africa/Kampala')}
                        value={leaveRequest.start_date}
                        onChange={(event) => setLeaveRequest({ ...leaveRequest, start_date: event.target.value })}
                      />
                    </label>
                    <label>
                      <span>End date</span>
                      <input
                        type="date"
                        required
                        min={leaveRequest.start_date}
                        value={leaveRequest.end_date}
                        onChange={(event) => setLeaveRequest({ ...leaveRequest, end_date: event.target.value })}
                      />
                    </label>
                  </div>
                  <label>
                    <span>Reason</span>
                    <textarea
                      required
                      rows={4}
                      maxLength={4000}
                      value={leaveRequest.reason}
                      onChange={(event) => setLeaveRequest({ ...leaveRequest, reason: event.target.value })}
                      placeholder="Share the details management needs to review your request."
                    />
                  </label>
                  <button className="button button-primary" type="submit" disabled={submitting}>
                    {submitting ? 'Submitting…' : 'Submit leave request'}
                  </button>
                </form>
              </section>
              <section className="self-service-panel">
                <PanelHeading title="My leave requests" detail="Review the status and management feedback for your requests." />
                {leaveRequests.length ? (
                  <div className="self-service-request-list">
                    {leaveRequests.map((row) => (
                      <article className="self-service-request-card" key={row.id}>
                        <div className="self-service-request-summary">
                          <div>
                            <small>{row.leave_type.replaceAll('_', ' ')} · {formatDate(row.submitted_at)}</small>
                            <strong>{formatDate(row.start_date)} – {formatDate(row.end_date)}</strong>
                            <span>{row.reason}</span>
                            {row.manager_comments && <span className="self-service-management-comment">{row.manager_comments}</span>}
                          </div>
                          <StatusBadge status={row.status} />
                        </div>
                      </article>
                    ))}
                  </div>
                ) : <EmptyState title="No leave requests" description="Requests you submit will appear here." />}
              </section>
            </section>
          )}

          {tab === 'requests' && (
            <section className="self-service-content" role="tabpanel">
              <section className="self-service-panel">
                <PanelHeading title="My requests" detail="Open any request to review its decision and payment history." />
                {requests.length ? (
                  <>
                    <div className="self-service-request-list">
                      {requests.map((request) => (
                        <article className="self-service-request-card" key={request.id}>
                          <button
                            type="button"
                            className="self-service-request-summary"
                            aria-expanded={selectedRequest === request.id}
                            onClick={() => setSelectedRequest((current) => current === request.id ? null : request.id)}
                          >
                            <div>
                              <small>{request.reference} · {formatDate(request.submitted_at)}</small>
                              <strong>{request.request_type === 'salary_payment' ? 'Salary payment' : 'Salary advance'}</strong>
                              <span>{request.reason.replaceAll('_', ' ')}{request.payroll_period ? ` · ${request.payroll_period}` : ''}</span>
                            </div>
                            <div className="self-service-request-amount">
                              <strong>{money(request.amount_requested_ugx)}</strong>
                              <StatusBadge status={request.status} />
                            </div>
                            <ChevronRight className={selectedRequest === request.id ? 'is-open' : ''} size={17} />
                          </button>
                          {selectedRequest === request.id && (
                            <div className="self-service-request-details">
                              <div className="self-service-request-values">
                                <span>Approved <strong>{money(request.amount_approved_ugx)}</strong></span>
                                <span>Paid <strong>{money(request.amount_disbursed_ugx)}</strong></span>
                                <span>Submitted <strong>{formatDate(request.submitted_at)}</strong></span>
                              </div>
                              {request.message && <p>{request.message}</p>}
                              {request.management_comments && <p className="self-service-management-comment"><strong>Management:</strong> {request.management_comments}</p>}
                              {request.disbursements.length > 0 && (
                                <div className="self-service-payment-events">
                                  <strong>Payments recorded</strong>
                                  {request.disbursements.map((payment) => (
                                    <span key={payment.cash_reference}>
                                      {formatDate(payment.payment_date)} · {money(payment.amount_ugx)} · {payment.cash_account} · {payment.cash_reference}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="self-service-history">
                                <strong>Request history</strong>
                                {request.history.map((event) => (
                                  <div key={event.id}>
                                    <span>{statusLabel(event.action)}</span>
                                    <small>{formatDate(event.created_at)} · {event.actor}{event.comments ? ` · ${event.comments}` : ''}</small>
                                  </div>
                                ))}
                              </div>
                              {['pending', 'under_review'].includes(request.status) && (
                                <button type="button" className="button button-outline button-small" onClick={() => void cancelRequest(request)}>Cancel request</button>
                              )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                    <Pagination page={requestsPage} onPage={setRequestPageNumber} />
                  </>
                ) : <EmptyState title="No requests yet" description="Salary payment and advance requests you submit will appear here." />}
              </section>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function MetricCard({
  label,
  value,
  icon,
  tone = '',
}: {
  label: string
  value: string | number
  icon: ReactNode
  tone?: string
}) {
  return (
    <article className={`self-service-metric ${tone}`}>
      <span>{icon}</span>
      <div><small>{label}</small><strong>{value}</strong></div>
    </article>
  )
}

function MiniMetric({ label, value }: { label: string; value: string | number }) {
  return <div className="self-service-mini-metric"><small>{label}</small><strong>{value}</strong></div>
}

function PanelHeading({ title, detail }: { title: string; detail: string }) {
  return <div className="self-service-panel-heading"><div><h2>{title}</h2><p>{detail}</p></div></div>
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`self-service-status status-${status}`}>{statusLabel(status)}</span>
}

function Pagination<T>({
  page,
  onPage,
}: {
  page: EmployeeSelfServicePage<T> | null
  onPage: (value: number) => void
}) {
  if (!page || page.count <= page.page_size) return null
  const pageCount = Math.ceil(page.count / page.page_size)
  return (
    <div className="self-service-pagination">
      <small>Page {page.page} of {pageCount} · {page.count} records</small>
      <div>
        <button type="button" className="button button-outline button-small" disabled={page.page <= 1} onClick={() => onPage(page.page - 1)}><ChevronLeft size={14} /> Previous</button>
        <button type="button" className="button button-outline button-small" disabled={page.page >= pageCount} onClick={() => onPage(page.page + 1)}>Next <ChevronRight size={14} /></button>
      </div>
    </div>
  )
}
