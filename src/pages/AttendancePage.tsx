import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Search,
  Save,
  UserCheck,
  UserRoundX,
  UsersRound,
} from 'lucide-react'
import { api } from '../api'
import type { FinanceEmployee, FinancePayrollAttendanceRecord } from '../purchasingTypes'
import { EmptyState, ErrorState, LoadingState, PageHeading } from '../components/ui'
import { todayDateInput } from '../utils'
import './AttendancePage.css'

type AttendanceMode = '' | 'full' | 'extra' | 'short' | 'late' | 'half_day' | 'leave' | 'missed'
type AttendanceStatus = '' | 'present' | 'absent' | 'late' | 'half_day' | 'on_leave'

type AttendanceDraft = {
  status: AttendanceStatus
  worked_hours: string
  adjustment_hours: string
  mode: AttendanceMode
  note: string
  check_in_time: string
  check_out_time: string
  correction_reason: string
  is_saved: boolean
}

const defaultDraft = (): AttendanceDraft => ({
  status: '',
  worked_hours: '8',
  adjustment_hours: '1',
  mode: '',
  note: '',
  check_in_time: '',
  check_out_time: '',
  correction_reason: '',
  is_saved: false,
})

const localDateString = (value: Date) => {
  const localDate = new Date(value.getTime() - value.getTimezoneOffset() * 60000)
  return localDate.toISOString().slice(0, 10)
}

const attendanceDrafts = (
  employees: FinanceEmployee[],
  records: FinancePayrollAttendanceRecord[],
): Record<number, AttendanceDraft> => {
  const recordsByEmployee = new Map(records.map((record) => [record.employee_id, record]))
  return Object.fromEntries(employees.map((employee) => {
    const record = recordsByEmployee.get(employee.id)
    if (!record) return [employee.id, defaultDraft()]
    if (record.status === 'absent') {
      return [employee.id, {
        status: 'absent',
        worked_hours: '0',
        adjustment_hours: '1',
        mode: 'missed',
        note: record.note,
        check_in_time: record.check_in_time,
        check_out_time: record.check_out_time,
        correction_reason: '',
        is_saved: true,
      }]
    }

    const hours = Number(record.worked_hours)
    const mode: AttendanceMode = record.status === 'on_leave'
      ? 'leave'
      : record.status === 'late'
        ? 'late'
        : record.status === 'half_day'
          ? 'half_day'
          : hours > 8 ? 'extra' : hours < 8 ? 'short' : 'full'
    const adjustment = hours > 8 ? hours - 8 : hours < 8 ? 8 - hours : 1
    return [employee.id, {
      status: record.status as AttendanceStatus,
      worked_hours: String(hours),
      adjustment_hours: String(adjustment),
      mode,
      note: record.note,
      check_in_time: record.check_in_time,
      check_out_time: record.check_out_time,
      correction_reason: '',
      is_saved: true,
    }]
  }))
}

export function AttendancePage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [workDate, setWorkDate] = useState(() => todayDateInput('Africa/Kampala'))
  const [employees, setEmployees] = useState<FinanceEmployee[]>([])
  const [drafts, setDrafts] = useState<Record<number, AttendanceDraft>>({})
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      api.financeEmployees(token),
      api.financePayrollAttendance(token, workDate),
    ])
      .then(([staff, attendance]) => {
        if (!active) return
        const activeEmployees = staff.filter((employee) => employee.is_active)
        setEmployees(activeEmployees)
        setDrafts(attendanceDrafts(activeEmployees, attendance.records))
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load attendance.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, workDate, refreshKey])

  const updateDraft = (employeeId: number, patch: Partial<AttendanceDraft>) => {
    setDrafts((current) => ({
      ...current,
      [employeeId]: { ...current[employeeId], ...patch },
    }))
  }

  const markFullDay = (employeeId: number) => updateDraft(employeeId, {
    status: 'present',
    worked_hours: '8',
    adjustment_hours: '1',
    mode: 'full',
  })

  const markMissed = (employeeId: number) => updateDraft(employeeId, {
    status: 'absent',
    worked_hours: '0',
    mode: 'missed',
    check_in_time: '',
    check_out_time: '',
  })

  const markSpecialStatus = (
    employeeId: number,
    status: 'late' | 'half_day' | 'on_leave',
  ) => updateDraft(employeeId, {
    status,
    mode: status === 'late' ? 'late' : status === 'half_day' ? 'half_day' : 'leave',
    worked_hours: status === 'on_leave' ? '8' : status === 'half_day' ? '4' : '7',
    check_in_time: status === 'on_leave' ? '' : drafts[employeeId]?.check_in_time ?? '',
    check_out_time: status === 'on_leave' ? '' : drafts[employeeId]?.check_out_time ?? '',
  })

  const setAdjustment = (
    employeeId: number,
    mode: 'extra' | 'short',
    value: string,
  ) => {
    const adjustment = Number(value)
    const workedHours = value && Number.isFinite(adjustment)
      ? String(mode === 'extra' ? 8 + adjustment : 8 - adjustment)
      : ''
    updateDraft(employeeId, {
      status: 'present',
      mode,
      adjustment_hours: value,
      worked_hours: workedHours,
    })
  }

  const filteredEmployees = useMemo(() => {
    const search = query.trim().toLowerCase()
    return employees.filter((employee) => {
      const draft = drafts[employee.id] ?? defaultDraft()
      const matchesSearch = !search
        || employee.name.toLowerCase().includes(search)
        || employee.employee_number.toLowerCase().includes(search)
        || employee.department.toLowerCase().includes(search)
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'unrecorded' ? !draft.status : draft.status === statusFilter)
      return matchesSearch && matchesStatus
    })
  }, [employees, drafts, query, statusFilter])

  const presentCount = employees.filter((employee) => ['present', 'late', 'half_day'].includes(drafts[employee.id]?.status ?? '')).length
  const leaveCount = employees.filter((employee) => drafts[employee.id]?.status === 'on_leave').length
  const absentCount = employees.filter((employee) => drafts[employee.id]?.status === 'absent').length
  const recordedCount = employees.filter((employee) => Boolean(drafts[employee.id]?.status)).length
  const totalHours = employees.reduce((total, employee) => {
    const draft = drafts[employee.id]
    return total + (['present', 'late', 'half_day'].includes(draft?.status ?? '')
      ? Number(draft?.worked_hours) || 0
      : 0)
  }, 0)

  const changeDate = (offset: number) => {
    const date = new Date(`${workDate}T12:00:00`)
    date.setDate(date.getDate() + offset)
    setWorkDate(localDateString(date))
  }

  const saveAttendance = async (event: FormEvent) => {
    event.preventDefault()
    const entries = employees
      .filter((employee) => drafts[employee.id]?.status)
      .map((employee) => {
        const draft = drafts[employee.id]
        return {
          employee_id: employee.id,
          status: draft.status,
          worked_hours: draft.status === 'absent' ? '0' : draft.worked_hours,
          note: draft.note,
          check_in_time: draft.check_in_time,
          check_out_time: draft.check_out_time,
          reason: draft.correction_reason,
        }
      })
    if (!entries.length) {
      setError('Mark at least one employee before saving attendance.')
      return
    }
    if (entries.some((entry) => ['present', 'late', 'half_day'].includes(entry.status) && (!entry.worked_hours || Number(entry.worked_hours) <= 0 || Number(entry.worked_hours) > 24))) {
      setError('Worked hours must be greater than zero and no more than 24.')
      return
    }
    if (entries.some((entry) => entry.status === 'on_leave' && Number(entry.worked_hours) !== 8)) {
      setError('Paid leave must be recorded as an 8-hour day.')
      return
    }

    setSaving(true)
    setError('')
    try {
      const result = await api.saveFinancePayrollAttendance(token, workDate, entries)
      setDrafts(attendanceDrafts(employees, result.records))
      notify(`Attendance saved for ${result.records.length} employee(s).`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save attendance.')
    } finally {
      setSaving(false)
    }
  }

  const weekday = (new Date(`${workDate}T12:00:00`).getDay() + 6) % 7
  const dayLabel = new Date(`${workDate}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <div className="attendance-page">
      <PageHeading
        eyebrow="PEOPLE & PAYROLL"
        title="Attendance"
        description="Record scheduled days, worked hours and exceptions. Saved entries feed directly into the monthly payroll preview."
        action={
          <button
            type="button"
            className="button button-outline"
            onClick={() => setRefreshKey((value) => value + 1)}
            disabled={loading}
          >
            Refresh records
          </button>
        }
      />

      <section className="attendance-date-panel" aria-label="Attendance date">
        <div className="attendance-date-copy">
          <span className="attendance-date-icon"><CalendarDays size={18} /></span>
          <div>
            <small>DAILY REGISTER</small>
            <strong>{dayLabel}</strong>
          </div>
        </div>
        <div className="attendance-date-actions">
          <button type="button" className="attendance-date-step" aria-label="Previous day" onClick={() => changeDate(-1)}>
            <ChevronLeft size={17} />
          </button>
          <input aria-label="Attendance date" type="date" value={workDate} onChange={(event) => setWorkDate(event.target.value)} />
          <button type="button" className="attendance-date-step" aria-label="Next day" onClick={() => changeDate(1)}>
            <ChevronRight size={17} />
          </button>
          <button type="button" className="button button-outline button-small" onClick={() => setWorkDate(todayDateInput('Africa/Kampala'))}>
            Today
          </button>
        </div>
      </section>

      <section className="attendance-summary-grid" aria-label="Attendance summary">
        <article className="attendance-summary-card">
          <span className="attendance-summary-icon"><UsersRound size={17} /></span>
          <div><small>Active employees</small><strong>{loading ? '—' : employees.length}</strong></div>
        </article>
        <article className="attendance-summary-card is-present">
          <span className="attendance-summary-icon"><UserCheck size={17} /></span>
          <div><small>At work</small><strong>{loading ? '—' : presentCount}</strong></div>
        </article>
        <article className="attendance-summary-card is-absent">
          <span className="attendance-summary-icon"><UserRoundX size={17} /></span>
          <div><small>Missed scheduled days</small><strong>{loading ? '—' : absentCount}</strong></div>
        </article>
        <article className="attendance-summary-card is-hours">
          <span className="attendance-summary-icon"><Clock3 size={17} /></span>
          <div><small>Hours recorded</small><strong>{loading ? '—' : totalHours.toFixed(2).replace(/\.?0+$/, '')}</strong></div>
        </article>
        <article className="attendance-summary-card is-leave">
          <span className="attendance-summary-icon"><CalendarDays size={17} /></span>
          <div><small>On leave</small><strong>{loading ? '—' : leaveCount}</strong></div>
        </article>
      </section>

      <form className="attendance-register-panel" onSubmit={(event) => void saveAttendance(event)}>
        <div className="attendance-register-heading">
          <div>
            <span className="attendance-eyebrow">STAFF REGISTER</span>
            <h2>Daily attendance</h2>
            <p>{recordedCount} of {employees.length} active employees marked · 8 hours is a standard day</p>
          </div>
          <button type="submit" className="button button-primary attendance-save-button" disabled={loading || saving || !employees.length}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save attendance'}
          </button>
        </div>

        <div className="attendance-filters">
          <label className="attendance-search">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search employee, number or department" />
          </label>
          <select aria-label="Filter attendance status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Everyone</option>
            <option value="unrecorded">Not recorded</option>
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="half_day">Half day</option>
            <option value="on_leave">On leave</option>
            <option value="absent">Absent</option>
          </select>
        </div>

        {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
        {loading ? <LoadingState label="Loading staff attendance…" /> : filteredEmployees.length ? (
          <div className="attendance-employee-list">
            {filteredEmployees.map((employee) => {
              const draft = drafts[employee.id] ?? defaultDraft()
              const isScheduled = employee.scheduled_weekdays.includes(weekday)
              const hours = Number(draft.worked_hours)
              return (
                <article className={`attendance-employee-card${['present', 'late', 'half_day'].includes(draft.status) ? ' is-marked-present' : ''}${draft.status === 'absent' ? ' is-marked-absent' : ''}${draft.status === 'on_leave' ? ' is-marked-leave' : ''}`} key={employee.id}>
                  <div className="attendance-employee-identity">
                    <span className="attendance-avatar">{employee.name.trim().slice(0, 1).toUpperCase() || 'E'}</span>
                    <div>
                      <strong>{employee.name}</strong>
                      <small>{employee.employee_number} · {employee.department || 'No department'}</small>
                    </div>
                  </div>

                  <div className="attendance-employee-schedule">
                    <span className={isScheduled ? 'is-scheduled' : ''}>{employee.scheduled_weekdays.length ? isScheduled ? 'Scheduled today' : 'Off day' : 'Schedule not set'}</span>
                    {['present', 'late', 'half_day'].includes(draft.status) && Number.isFinite(hours) && hours > 0
                      ? <strong>{hours.toFixed(2).replace(/\.?0+$/, '')} h worked</strong>
                      : draft.status === 'absent'
                        ? <strong>Absent</strong>
                        : draft.status === 'on_leave'
                          ? <strong>On approved leave</strong>
                        : <small>Not recorded</small>}
                  </div>

                  <div className="attendance-quick-actions" role="group" aria-label={`${employee.name} attendance actions`}>
                    <button type="button" className={`attendance-action attendance-action-present${draft.mode === 'full' ? ' is-selected' : ''}`} onClick={() => markFullDay(employee.id)}>
                      <UserCheck size={14} /> Present
                    </button>
                    <button type="button" className={`attendance-action${draft.mode === 'extra' ? ' is-selected' : ''}`} onClick={() => setAdjustment(employee.id, 'extra', draft.mode === 'extra' ? draft.adjustment_hours : '1')}>
                      Extra hours
                    </button>
                    <button type="button" className={`attendance-action${draft.mode === 'short' ? ' is-selected' : ''}`} onClick={() => setAdjustment(employee.id, 'short', draft.mode === 'short' ? draft.adjustment_hours : '1')}>
                      Short hours
                    </button>
                    <button type="button" className={`attendance-action${draft.mode === 'late' ? ' is-selected' : ''}`} onClick={() => markSpecialStatus(employee.id, 'late')}>
                      Late
                    </button>
                    <button type="button" className={`attendance-action${draft.mode === 'half_day' ? ' is-selected' : ''}`} onClick={() => markSpecialStatus(employee.id, 'half_day')}>
                      Half day
                    </button>
                    <button type="button" className={`attendance-action${draft.mode === 'leave' ? ' is-selected' : ''}`} disabled={!isScheduled} onClick={() => markSpecialStatus(employee.id, 'on_leave')}>
                      On leave
                    </button>
                    <button type="button" className={`attendance-action attendance-action-absent${draft.mode === 'missed' ? ' is-selected' : ''}`} disabled={!isScheduled} onClick={() => markMissed(employee.id)}>
                      <UserRoundX size={14} /> Missed
                    </button>
                  </div>

                  {(draft.mode === 'extra' || draft.mode === 'short') && (
                    <label className="attendance-adjustment">
                      <span>{draft.mode === 'extra' ? 'Extra hours' : 'Hours short'}</span>
                      <input
                        type="number"
                        min="0.25"
                        max={draft.mode === 'extra' ? 16 : 7.75}
                        step="0.25"
                        value={draft.adjustment_hours}
                        onChange={(event) => setAdjustment(employee.id, draft.mode as 'extra' | 'short', event.target.value)}
                        aria-label={`${employee.name} ${draft.mode === 'extra' ? 'extra hours' : 'short hours'}`}
                      />
                      <small>Total: {draft.worked_hours || '—'} h</small>
                    </label>
                  )}
                  {draft.status && draft.status !== 'absent' && draft.status !== 'on_leave' && (
                    <div className="attendance-time-fields">
                      <label>Check-in<input type="time" value={draft.check_in_time} onChange={(event) => updateDraft(employee.id, { check_in_time: event.target.value })} /></label>
                      <label>Check-out<input type="time" value={draft.check_out_time} onChange={(event) => updateDraft(employee.id, { check_out_time: event.target.value })} /></label>
                    </div>
                  )}
                  {draft.status && (
                    <input
                      className="attendance-note"
                      value={draft.note}
                      maxLength={240}
                      onChange={(event) => updateDraft(employee.id, { note: event.target.value })}
                      placeholder="Optional note"
                      aria-label={`${employee.name} attendance note`}
                    />
                  )}
                  {draft.is_saved && (
                    <input
                      className="attendance-note attendance-correction-reason"
                      value={draft.correction_reason}
                      maxLength={240}
                      onChange={(event) => updateDraft(employee.id, { correction_reason: event.target.value })}
                      placeholder="Correction reason (required if changing this saved record)"
                      aria-label={`${employee.name} correction reason`}
                    />
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <EmptyState
            title={employees.length ? 'No matching employees' : 'No active employees'}
            description={employees.length ? 'Try another search or attendance filter.' : 'Add active employee records in Staff Management to start recording attendance.'}
          />
        )}

        <div className="attendance-register-footer">
          <span><Clock3 size={14} /> Extra and short hours calculate against the 8-hour standard day.</span>
          <button type="submit" className="button button-primary" disabled={loading || saving || !employees.length}>
            <Save size={15} /> {saving ? 'Saving…' : `Save ${recordedCount} marked`}
          </button>
        </div>
      </form>
    </div>
  )
}
