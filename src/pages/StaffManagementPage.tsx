import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Eye, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { api } from '../api'
import type {
  StaffDepartment,
  StaffEmployee,
  StaffAccountLinkOption,
  StaffOverviewData,
  StaffPosition,
  StaffPositionDetails,
  StaffDepartmentDetails,
} from '../purchasingTypes'
import { EmptyState, ErrorState, FormField, LoadingState, Modal, PageHeading, StatusPill } from '../components/ui'
import { formatUGX } from '../utils'
import { StaffRequestsPanel } from './StaffRequestsPanel'
import { StaffLeaveRequestsPanel } from './StaffLeaveRequestsPanel'
import './StaffManagementPage.css'

type StaffTab = 'overview' | 'employees' | 'departments' | 'requests' | 'leave-requests'
type StaffRequestNavigationTarget = {
  tab: 'requests' | 'leave-requests'
  requestId: number
}

const staffTabs: Array<{ value: StaffTab; label: string }> = [
  { value: 'overview', label: 'Staff overview' },
  { value: 'employees', label: 'Employee records' },
  { value: 'departments', label: 'Departments & positions' },
  { value: 'requests', label: 'Staff Requests' },
  { value: 'leave-requests', label: 'Leave requests' },
]

type EmployeeFormData = {
  first_name: string
  middle_name: string
  last_name: string
  employee_number: string
  user_id: string
  date_of_birth: string
  gender: string
  nationality: string
  national_id: string
  phone: string
  email: string
  address: string
  emergency_contact_name: string
  emergency_contact_relationship: string
  emergency_contact_phone: string
  department_id: string
  position_id: string
  employment_type: string
  reporting_manager_id: string
  date_hired: string
  contract_start_date: string
  contract_end_date: string
  probation_months: string
  work_location: string
  employee_category: string
  profile_photo_url: string
  basic_salary_ugx: string
  pay_basis: 'monthly' | 'daily'
  daily_rate_ugx: string
  scheduled_weekdays: number[]
  payment_method: string
  bank_name: string
  bank_account_name: string
  bank_account_number: string
  mobile_money_provider: string
  mobile_money_number: string
  is_active: boolean
}

const blankEmployeeForm = (): EmployeeFormData => ({
  first_name: '',
  middle_name: '',
  last_name: '',
  employee_number: '',
  user_id: '',
  date_of_birth: '',
  gender: '',
  nationality: '',
  national_id: '',
  phone: '',
  email: '',
  address: '',
  emergency_contact_name: '',
  emergency_contact_relationship: '',
  emergency_contact_phone: '',
  department_id: '',
  position_id: '',
  employment_type: 'permanent',
  reporting_manager_id: '',
  date_hired: '',
  contract_start_date: '',
  contract_end_date: '',
  probation_months: '',
  work_location: '',
  employee_category: '',
  profile_photo_url: '',
  basic_salary_ugx: '0',
  pay_basis: 'monthly',
  daily_rate_ugx: '0',
  scheduled_weekdays: [],
  payment_method: '',
  bank_name: '',
  bank_account_name: '',
  bank_account_number: '',
  mobile_money_provider: '',
  mobile_money_number: '',
  is_active: true,
})

export function StaffManagementPage({
  token,
  notify,
  canManageStaff,
  canManageRequests,
  isSuperuser,
  requestNavigationTarget,
  onRequestNavigationConsumed,
}: {
  token: string
  notify: (message: string) => void
  canManageStaff: boolean
  canManageRequests: boolean
  isSuperuser: boolean
  requestNavigationTarget: StaffRequestNavigationTarget | null
  onRequestNavigationConsumed: () => void
}) {
  const [tab, setTab] = useState<StaffTab>(
    requestNavigationTarget?.tab ?? (canManageStaff ? 'overview' : 'requests'),
  )
  const [requestTarget, setRequestTarget] = useState(requestNavigationTarget)
  const [overview, setOverview] = useState<StaffOverviewData | null>(null)
  const [employees, setEmployees] = useState<StaffEmployee[]>([])
  const [departments, setDepartments] = useState<StaffDepartment[]>([])
  const [positions, setPositions] = useState<StaffPosition[]>([])
  const [query, setQuery] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [activeFilter, setActiveFilter] = useState('active')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [employeeModalOpen, setEmployeeModalOpen] = useState(false)
  const [employeeToEdit, setEmployeeToEdit] = useState<StaffEmployee | null>(null)
  const [employeeToPreview, setEmployeeToPreview] = useState<StaffEmployee | null>(null)
  const [employeeDeleteConfirmation, setEmployeeDeleteConfirmation] = useState<StaffEmployee | null>(null)
  const [employeeDeleteError, setEmployeeDeleteError] = useState('')
  const [deletingEmployeeId, setDeletingEmployeeId] = useState<number | null>(null)
  const [departmentModalOpen, setDepartmentModalOpen] = useState(false)
  const [departmentToEdit, setDepartmentToEdit] = useState<StaffDepartment | null>(null)
  const [positionModalOpen, setPositionModalOpen] = useState(false)
  const [positionToEdit, setPositionToEdit] = useState<StaffPosition | null>(null)
  const [departmentSearch, setDepartmentSearch] = useState('')
  const [departmentStatusFilter, setDepartmentStatusFilter] = useState('all')
  const [departmentManagerFilter, setDepartmentManagerFilter] = useState('')
  const [departmentSort, setDepartmentSort] = useState('name')
  const [positionSearch, setPositionSearch] = useState('')
  const [positionDepartmentFilter, setPositionDepartmentFilter] = useState('')
  const [positionStatusFilter, setPositionStatusFilter] = useState('all')
  const [positionSort, setPositionSort] = useState('name')
  const [organizationDetail, setOrganizationDetail] = useState<{
    kind: 'department' | 'position'
    id: number
  } | null>(null)
  const visibleStaffTabs = useMemo(() => staffTabs.filter((item) =>
    item.value === 'requests' || item.value === 'leave-requests'
      ? canManageRequests
      : canManageStaff
  ), [canManageRequests, canManageStaff])

  useEffect(() => {
    if (!requestNavigationTarget) return
    setRequestTarget(requestNavigationTarget)
    setTab(requestNavigationTarget.tab)
    onRequestNavigationConsumed()
  }, [onRequestNavigationConsumed, requestNavigationTarget])

  useEffect(() => {
    if (!visibleStaffTabs.some((item) => item.value === tab)) {
      setTab(visibleStaffTabs[0]?.value ?? 'requests')
    }
  }, [canManageRequests, canManageStaff, tab, visibleStaffTabs])

  useEffect(() => {
    let active = true
    if (!canManageStaff) {
      setLoading(false)
      return () => { active = false }
    }
    const load = async () => {
      try {
        const [summary, staffRows, departmentRows, positionRows] = await Promise.all([
          api.staffOverview(token),
          api.staffEmployees(token),
          api.staffDepartments(token),
          api.staffPositions(token),
        ])
        if (!active) return
        setOverview(summary)
        setEmployees(staffRows)
        setDepartments(departmentRows)
        setPositions(positionRows)
      } catch (requestError) {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : 'Could not load staff records.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [canManageStaff, token, refreshKey])

  const filteredEmployees = useMemo(() => employees.filter((employee) => {
    const text = query.trim().toLowerCase()
    const matchesText = !text
      || employee.name.toLowerCase().includes(text)
      || employee.employee_number.toLowerCase().includes(text)
      || employee.email.toLowerCase().includes(text)
      || employee.phone.toLowerCase().includes(text)
    const matchesDepartment = !departmentFilter || String(employee.department_id) === departmentFilter
    const matchesStatus = activeFilter === 'all'
      || employee.is_active === (activeFilter === 'active')
    return matchesText && matchesDepartment && matchesStatus
  }), [employees, query, departmentFilter, activeFilter])

  const filteredDepartments = useMemo(() => {
    const search = departmentSearch.trim().toLowerCase()
    return departments
      .filter((department) => !search
        || department.name.toLowerCase().includes(search)
        || department.code.toLowerCase().includes(search))
      .filter((department) => departmentStatusFilter === 'all'
        || department.is_active === (departmentStatusFilter === 'active'))
      .filter((department) => !departmentManagerFilter
        || (departmentManagerFilter === 'none'
          ? department.manager_id === null
          : String(department.manager_id) === departmentManagerFilter))
      .sort((left, right) => departmentSort === 'employee_count' || departmentSort === '-employee_count'
        ? (departmentSort === '-employee_count'
          ? right.employee_count - left.employee_count
          : left.employee_count - right.employee_count) || left.name.localeCompare(right.name)
        : departmentSort === '-name'
          ? right.name.localeCompare(left.name)
          : left.name.localeCompare(right.name))
  }, [departments, departmentSearch, departmentStatusFilter, departmentManagerFilter, departmentSort])

  const filteredPositions = useMemo(() => {
    const search = positionSearch.trim().toLowerCase()
    return positions
      .filter((position) => !search
        || position.name.toLowerCase().includes(search)
        || position.code.toLowerCase().includes(search))
      .filter((position) => !positionDepartmentFilter
        || String(position.department_id) === positionDepartmentFilter)
      .filter((position) => positionStatusFilter === 'all'
        || position.is_active === (positionStatusFilter === 'active'))
      .sort((left, right) => positionSort === 'employee_count' || positionSort === '-employee_count'
        ? (positionSort === '-employee_count'
          ? right.employee_count - left.employee_count
          : left.employee_count - right.employee_count) || left.name.localeCompare(right.name)
        : positionSort === '-name'
          ? right.name.localeCompare(left.name)
          : left.name.localeCompare(right.name))
  }, [positions, positionSearch, positionDepartmentFilter, positionStatusFilter, positionSort])

  const closeEmployeeModal = () => {
    setEmployeeModalOpen(false)
    setEmployeeToEdit(null)
  }
  const closeDepartmentModal = () => {
    setDepartmentModalOpen(false)
    setDepartmentToEdit(null)
  }
  const closePositionModal = () => {
    setPositionModalOpen(false)
    setPositionToEdit(null)
  }
  const reload = () => {
    setLoading(true)
    setError('')
    setRefreshKey((value) => value + 1)
  }
  const refresh = (message: string) => {
    closeEmployeeModal()
    closeDepartmentModal()
    closePositionModal()
    reload()
    notify(message)
  }
  const deleteEmployee = async () => {
    if (!employeeDeleteConfirmation) return
    const employee = employeeDeleteConfirmation
    setDeletingEmployeeId(employee.id)
    setEmployeeDeleteError('')
    try {
      await api.deleteStaffEmployee(token, employee.id)
      setEmployeeDeleteConfirmation(null)
      reload()
      notify(`Employee ${employee.name} deleted.`)
    } catch (requestError: unknown) {
      setEmployeeDeleteError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not delete this employee record.',
      )
    } finally {
      setDeletingEmployeeId(null)
    }
  }
  const initializeSuggestedDepartments = async () => {
    try {
      const result = await api.initializeStaffDepartments(token)
      reload()
      notify(result.created_count
        ? `${result.created_count} suggested department${result.created_count === 1 ? '' : 's'} added.`
        : 'Suggested departments are already set up.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not initialize suggested departments.')
    }
  }
  const toggleDepartment = async (department: StaffDepartment) => {
    if (department.is_active) {
      const warning = `Deactivate ${department.name} (${department.code})?\n\n${department.employee_count} employee(s), including ${department.active_employee_count} active, and ${department.position_count} position(s) are assigned. Active employees must be reassigned first; historical assignments remain intact.`
      if (department.active_employee_count > 0) {
        window.alert(warning)
        return
      }
      if (!window.confirm(warning)) return
    }
    try {
      await api.updateStaffDepartment(token, department.id, { is_active: !department.is_active })
      reload()
      notify(`Department ${department.is_active ? 'deactivated' : 'activated'}.`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update department status.')
    }
  }
  const togglePosition = async (position: StaffPosition) => {
    if (position.is_active) {
      const warning = `Deactivate ${position.name} (${position.code})?\n\n${position.employee_count} employee(s), including ${position.active_employee_count} active, are assigned. Active employees must be reassigned first; historical assignments remain intact.`
      if (position.active_employee_count > 0) {
        window.alert(warning)
        return
      }
      if (!window.confirm(warning)) return
    }
    try {
      await api.updateStaffPosition(token, position.id, { is_active: !position.is_active })
      reload()
      notify(`Position ${position.is_active ? 'deactivated' : 'activated'}.`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update position status.')
    }
  }
  const editOrganizationDetail = (detail: { kind: 'department' | 'position'; id: number }) => {
    setOrganizationDetail(null)
    if (detail.kind === 'department') {
      const department = departments.find((row) => row.id === detail.id)
      if (department) {
        setDepartmentToEdit(department)
        setDepartmentModalOpen(true)
      }
    } else {
      const position = positions.find((row) => row.id === detail.id)
      if (position) {
        setPositionToEdit(position)
        setPositionModalOpen(true)
      }
    }
  }

  return (
    <div className="staff-page">
      <PageHeading
        eyebrow="PEOPLE & OPERATIONS"
        title="Staff Management"
        description={canManageStaff
          ? 'Manage employee records, departments, positions and staff requests.'
          : 'Review and manage employee payment and advance requests.'}
        action={
          <div className="staff-tabs" role="tablist" aria-label="Staff management sections">
            {visibleStaffTabs.map((item) => (
              <button
                type="button"
                role="tab"
                aria-selected={tab === item.value}
                key={item.value}
                onClick={() => {
                  setTab(item.value)
                  setRequestTarget(null)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />
      {error && <ErrorState message={error} retry={reload} />}
      {loading ? <LoadingState label="Loading staff records…" /> : (
        <>
          {tab === 'overview' && overview && (
            <section className="staff-overview">
              <div className="staff-metrics">
                <article className="staff-metric">
                  <span className="staff-metric-icon"><Users size={17} /></span>
                  <div><small>Total employees</small><strong>{overview.total_employees}</strong></div>
                </article>
                <article className="staff-metric">
                  <span className="staff-metric-icon active"><Users size={17} /></span>
                  <div><small>Active employees</small><strong>{overview.active_employees}</strong></div>
                </article>
                <article className="staff-metric">
                  <span className="staff-metric-icon inactive"><Users size={17} /></span>
                  <div><small>Inactive employees</small><strong>{overview.inactive_employees}</strong></div>
                </article>
              </div>
              <section className="staff-panel">
                <div className="staff-panel-heading">
                  <div><span className="staff-eyebrow">TEAM STRUCTURE</span><h2>Employees by department</h2></div>
                  <button type="button" className="button button-outline button-small" onClick={() => setTab('departments')}>Manage departments</button>
                </div>
                {overview.by_department.length ? (
                  <div className="staff-department-chart">
                    {overview.by_department.map((row) => {
                      const maxCount = Math.max(1, ...overview.by_department.map((item) => item.count))
                      return (
                        <div className="staff-department-row" key={row.department_id ?? 'unassigned'}>
                          <span>{row.department}</span>
                          <div className="staff-department-track"><span style={{ width: `${Math.max(4, row.count / maxCount * 100)}%` }} /></div>
                          <strong>{row.count}</strong>
                        </div>
                      )
                    })}
                  </div>
                ) : <EmptyState title="No departments yet" description="Create departments and assign employees to see staffing levels." />}
              </section>
            </section>
          )}

          {tab === 'employees' && (
            <section className="staff-panel">
              <div className="staff-panel-heading">
                <div><span className="staff-eyebrow">EMPLOYEE REGISTER</span><h2>Employee records</h2></div>
                <button type="button" className="button button-primary" onClick={() => setEmployeeModalOpen(true)}>
                  <Plus size={15} /> Add employee
                </button>
              </div>
              <div className="staff-filters">
                <label className="staff-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, number, phone or email" /></label>
                <select aria-label="Filter by department" value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}>
                  <option value="">All departments</option>
                  {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
                </select>
                <select aria-label="Filter by employment status" value={activeFilter} onChange={(event) => setActiveFilter(event.target.value)}>
                  <option value="active">Active employees</option>
                  <option value="inactive">Inactive employees</option>
                  <option value="all">All statuses</option>
                </select>
              </div>
              {filteredEmployees.length ? (
                <div className="table-wrap staff-table-wrap">
                  <table className="data-table staff-table">
                    <thead><tr><th>Employee</th><th>Department</th><th>Position</th><th>Employment</th><th>Basic salary</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>
                      {filteredEmployees.map((employee) => (
                        <tr
                          key={employee.id}
                          className="staff-employee-row-clickable"
                          onClick={(event) => {
                            if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea')) {
                              return
                            }
                            setEmployeeToPreview(employee)
                          }}
                        >
                          <td>
                            <div className="staff-employee-summary">
                              {employee.profile_photo_url
                                ? <img src={employee.profile_photo_url} alt="" loading="lazy" />
                                : <span aria-hidden="true">{employee.name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase()}</span>}
                              <div>
                                <button
                                  type="button"
                                  className="staff-employee-name"
                                  aria-label={`View details for ${employee.name}`}
                                  onClick={() => setEmployeeToPreview(employee)}
                                >
                                  {employee.name}
                                </button>
                                <small>{employee.employee_number}</small>
                              </div>
                            </div>
                          </td>
                          <td>{employee.department || 'Unassigned'}</td>
                          <td>{employee.position || '—'}</td>
                          <td>{employee.employment_type.replaceAll('_', ' ')}</td>
                          <td>{formatUGX(Number(employee.basic_salary_ugx))}</td>
                          <td><StatusPill status={employee.is_active ? 'active' : 'inactive'} /></td>
                          <td>
                            <div className="staff-row-actions">
                              <button type="button" className="button button-outline button-small" onClick={() => { setEmployeeToEdit(employee); setEmployeeModalOpen(true) }}>
                                <Pencil size={13} /> Edit
                              </button>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                onClick={() => {
                                  const prompt = employee.is_active ? 'Deactivate' : 'Reactivate'
                                  if (window.confirm(`${prompt} ${employee.name}?`)) {
                                    void api.updateStaffEmployee(token, employee.id, { is_active: !employee.is_active })
                                      .then(() => { reload(); notify(`Employee ${employee.is_active ? 'deactivated' : 'reactivated'}.`) })
                                      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Could not update employee status.'))
                                  }
                                }}
                              >
                                {employee.is_active ? 'Deactivate' : 'Reactivate'}
                              </button>
                              {isSuperuser && (
                                <button
                                  type="button"
                                  className="button button-outline button-small button-danger"
                                  onClick={() => {
                                    setEmployeeDeleteError('')
                                    setEmployeeDeleteConfirmation(employee)
                                  }}
                                >
                                  <Trash2 size={13} /> Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <EmptyState title="No employees found" description="Try changing the filters or add an employee record." />}
            </section>
          )}

          {tab === 'departments' && (
            <>
              {overview && (
                <div className="staff-metrics staff-organization-metrics">
                  <article className="staff-metric"><span className="staff-metric-icon"><Users size={17} /></span><div><small>Departments</small><strong>{overview.active_departments} <small>active / {overview.total_departments} total</small></strong></div></article>
                  <article className="staff-metric"><span className="staff-metric-icon active"><Users size={17} /></span><div><small>Positions</small><strong>{overview.active_positions} <small>active / {overview.total_positions} total</small></strong></div></article>
                  <article className="staff-metric"><span className="staff-metric-icon"><Users size={17} /></span><div><small>Active employees assigned</small><strong>{overview.employees_assigned}</strong></div></article>
                  <article className="staff-metric"><span className="staff-metric-icon inactive"><Users size={17} /></span><div><small>Departments without managers</small><strong>{overview.departments_without_managers}</strong><small>{overview.departments_without_employees} departments without employees</small></div></article>
                </div>
              )}

              <section className="staff-organization">
              <section className="staff-panel">
                <div className="staff-panel-heading">
                  <div><span className="staff-eyebrow">ORGANIZATION</span><h2>Departments</h2></div>
                  <div className="staff-row-actions">
                    <button type="button" className="button button-outline button-small" onClick={() => void initializeSuggestedDepartments()}>Add suggested</button>
                    <button type="button" className="button button-primary" onClick={() => { setDepartmentToEdit(null); setDepartmentModalOpen(true) }}><Plus size={15} /> Add department</button>
                  </div>
                </div>
                <div className="staff-filters organization-filters">
                  <label className="staff-search"><Search size={16} /><input value={departmentSearch} onChange={(event) => setDepartmentSearch(event.target.value)} placeholder="Search departments or code" /></label>
                  <select aria-label="Filter departments by status" value={departmentStatusFilter} onChange={(event) => setDepartmentStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
                  <select aria-label="Filter departments by manager" value={departmentManagerFilter} onChange={(event) => setDepartmentManagerFilter(event.target.value)}><option value="">All managers</option><option value="none">No manager</option>{employees.filter((employee) => employee.is_active).map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select>
                  <select aria-label="Sort departments" value={departmentSort} onChange={(event) => setDepartmentSort(event.target.value)}><option value="name">Name A–Z</option><option value="-name">Name Z–A</option><option value="-employee_count">Most employees</option><option value="employee_count">Fewest employees</option></select>
                </div>
                {filteredDepartments.length ? (
                  <div className="table-wrap staff-table-wrap">
                    <table className="data-table staff-table">
                      <thead><tr><th>Department</th><th>Manager</th><th>Employees</th><th>Positions</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>{filteredDepartments.map((department) => (
                        <tr key={department.id}>
                          <td><strong>{department.name}</strong><small>{department.code}</small></td>
                          <td>{department.manager || '—'}</td>
                          <td>{department.employee_count}</td>
                          <td>{department.position_count}</td>
                          <td><StatusPill status={department.is_active ? 'active' : 'inactive'} /></td>
                          <td><div className="staff-row-actions">
                            <button type="button" className="button button-outline button-small" onClick={() => setOrganizationDetail({ kind: 'department', id: department.id })}><Eye size={13} /> View</button>
                            <button type="button" className="button button-outline button-small" onClick={() => { setDepartmentToEdit(department); setDepartmentModalOpen(true) }}><Pencil size={13} /> Edit</button>
                            <button type="button" className="button button-outline button-small" onClick={() => void toggleDepartment(department)}>{department.is_active ? 'Deactivate' : 'Activate'}</button>
                          </div></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : departments.length ? <EmptyState title="No matching departments" description="Change your search or filters to see departments." /> : <EmptyState title="No departments configured" description="Add a department or initialize Kalitusi’s suggested departments to get started." />}
              </section>

              <section className="staff-panel">
                <div className="staff-panel-heading">
                  <div><span className="staff-eyebrow">JOB CATALOG</span><h2>Positions</h2></div>
                  <button type="button" className="button button-primary" onClick={() => { setPositionToEdit(null); setPositionModalOpen(true) }} disabled={!departments.some((department) => department.is_active)}><Plus size={15} /> Add position</button>
                </div>
                <div className="staff-filters organization-filters">
                  <label className="staff-search"><Search size={16} /><input value={positionSearch} onChange={(event) => setPositionSearch(event.target.value)} placeholder="Search positions or code" /></label>
                  <select aria-label="Filter positions by department" value={positionDepartmentFilter} onChange={(event) => setPositionDepartmentFilter(event.target.value)}><option value="">All departments</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
                  <select aria-label="Filter positions by status" value={positionStatusFilter} onChange={(event) => setPositionStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
                  <select aria-label="Sort positions" value={positionSort} onChange={(event) => setPositionSort(event.target.value)}><option value="name">Title A–Z</option><option value="-name">Title Z–A</option><option value="-employee_count">Most employees</option><option value="employee_count">Fewest employees</option></select>
                </div>
                {filteredPositions.length ? (
                  <div className="table-wrap staff-table-wrap">
                    <table className="data-table staff-table">
                      <thead><tr><th>Position</th><th>Department</th><th>Employees</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>{filteredPositions.map((position) => (
                        <tr key={position.id}>
                          <td><strong>{position.name}</strong><small>{position.code} · {position.responsibilities || 'No responsibilities defined'}</small></td>
                          <td>{position.department}</td>
                          <td>{position.employee_count}</td>
                          <td><StatusPill status={position.is_active ? 'active' : 'inactive'} /></td>
                          <td><div className="staff-row-actions">
                            <button type="button" className="button button-outline button-small" onClick={() => setOrganizationDetail({ kind: 'position', id: position.id })}><Eye size={13} /> View</button>
                            <button type="button" className="button button-outline button-small" onClick={() => { setPositionToEdit(position); setPositionModalOpen(true) }}><Pencil size={13} /> Edit</button>
                            <button type="button" className="button button-outline button-small" onClick={() => void togglePosition(position)}>{position.is_active ? 'Deactivate' : 'Activate'}</button>
                          </div></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : positions.length ? <EmptyState title="No matching positions" description="Change your search or filters to see positions." /> : <EmptyState title="No positions configured" description="Create job positions and link them to active departments." />}
              </section>
              </section>
            </>
          )}

          {tab === 'requests' && (
            <StaffRequestsPanel
              token={token}
              notify={notify}
              initialRequestId={requestTarget?.tab === 'requests' ? requestTarget.requestId : null}
            />
          )}
          {tab === 'leave-requests' && (
            <StaffLeaveRequestsPanel
              token={token}
              notify={notify}
              initialRequestId={requestTarget?.tab === 'leave-requests' ? requestTarget.requestId : null}
            />
          )}
        </>
      )}

      {employeeModalOpen && (
        <EmployeeModal
          key={employeeToEdit?.id ?? 'new'}
          token={token}
          employee={employeeToEdit}
          departments={departments.filter((department) => department.is_active)}
          positions={positions.filter((position) => position.is_active)}
          employees={employees}
          onClose={closeEmployeeModal}
          onSaved={() => refresh(employeeToEdit ? 'Employee record updated.' : 'Employee added to staff records.')}
        />
      )}
      {employeeToPreview && (
        <EmployeePreviewModal
          key={employeeToPreview.id}
          token={token}
          employee={employeeToPreview}
          onClose={() => setEmployeeToPreview(null)}
          onEdit={() => {
            setEmployeeToEdit(employeeToPreview)
            setEmployeeToPreview(null)
            setEmployeeModalOpen(true)
          }}
        />
      )}
      {departmentModalOpen && (
        <DepartmentModal
          token={token}
          department={departmentToEdit}
          employees={employees.filter((employee) =>
            employee.is_active || employee.id === departmentToEdit?.manager_id)}
          onClose={closeDepartmentModal}
          onSaved={() => refresh(departmentToEdit ? 'Department updated.' : 'Department created.')}
        />
      )}
      {positionModalOpen && (
        <PositionModal
          token={token}
          position={positionToEdit}
          departments={departments.filter((department) =>
            department.is_active || department.id === positionToEdit?.department_id)}
          positions={positions}
          onClose={closePositionModal}
          onSaved={() => refresh(positionToEdit ? 'Position updated.' : 'Position created.')}
        />
      )}
      {organizationDetail && (
        <OrganizationDetailModal
          token={token}
          detail={organizationDetail}
          onClose={() => setOrganizationDetail(null)}
          onEdit={() => editOrganizationDetail(organizationDetail)}
        />
      )}
      {employeeDeleteConfirmation && (
        <Modal
          title={`Delete employee record for "${employeeDeleteConfirmation.name}"?`}
          subtitle="Employee-specific history and linked staff records will be permanently deleted. Payroll batches and journals shared with other employees will remain; the linked login account will stay active and be unlinked."
          onClose={() => {
            if (deletingEmployeeId !== employeeDeleteConfirmation.id) {
              setEmployeeDeleteConfirmation(null)
              setEmployeeDeleteError('')
            }
          }}
        >
          <div className="staff-delete-confirmation">
            <p>This action cannot be undone. This employee's attendance, payroll line, requests, tasks, assignment history, and any payroll batch used only by this employee will be deleted. Shared payroll batches and journals will be retained.</p>
            {employeeDeleteError && <div className="form-error" role="alert">{employeeDeleteError}</div>}
            <div className="staff-delete-actions">
              <button
                type="button"
                className="button button-outline"
                disabled={deletingEmployeeId === employeeDeleteConfirmation.id}
                onClick={() => {
                  setEmployeeDeleteConfirmation(null)
                  setEmployeeDeleteError('')
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-danger button-outline"
                disabled={deletingEmployeeId === employeeDeleteConfirmation.id}
                onClick={() => void deleteEmployee()}
              >
                <Trash2 size={15} />
                {deletingEmployeeId === employeeDeleteConfirmation.id ? 'Deleting…' : 'Delete employee'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function EmployeePreviewModal({
  token,
  employee,
  onClose,
  onEdit,
}: {
  token: string
  employee: StaffEmployee
  onClose: () => void
  onEdit: () => void
}) {
  const [details, setDetails] = useState<StaffEmployee | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.staffEmployee(token, employee.id)
      .then((record) => {
        if (active) setDetails(record)
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load employee details.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [employee.id, refreshKey, token])

  const display = (value?: string | null) => value?.trim() || '—'
  const date = (value?: string) => {
    if (!value) return '—'
    const parsed = new Date(`${value.slice(0, 10)}T12:00:00`)
    return Number.isNaN(parsed.getTime())
      ? value
      : parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  }
  const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

  return (
    <Modal
      className="staff-employee-preview-modal"
      title="Employee details"
      subtitle={`${employee.name} · ${employee.employee_number}`}
      onClose={onClose}
    >
      {loading && !details ? <LoadingState label="Loading employee details…" /> : error && !details ? (
        <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />
      ) : details ? (
        <div className="staff-employee-preview">
          <div className="staff-employee-preview-heading">
            {details.profile_photo_url
              ? <img src={details.profile_photo_url} alt="" />
              : <span aria-hidden="true">{details.name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase()}</span>}
            <div>
              <h3>{details.name}</h3>
              <p>{details.employee_number}</p>
            </div>
            <StatusPill status={details.is_active ? 'active' : 'inactive'} />
          </div>

          <section className="staff-preview-section">
            <h3>Personal information</h3>
            <div className="staff-preview-grid">
              <EmployeePreviewField label="First name" value={display(details.first_name)} />
              <EmployeePreviewField label="Middle name" value={display(details.middle_name)} />
              <EmployeePreviewField label="Last name" value={display(details.last_name)} />
              <EmployeePreviewField label="Date of birth" value={date(details.date_of_birth)} />
              <EmployeePreviewField label="Gender" value={display(details.gender)} />
              <EmployeePreviewField label="Nationality" value={display(details.nationality)} />
              <EmployeePreviewField label="National ID" value={display(details.national_id)} />
              <EmployeePreviewField label="Phone" value={display(details.phone)} />
              <EmployeePreviewField label="Email" value={display(details.email)} />
              <EmployeePreviewField label="Residential address" value={display(details.address)} />
            </div>
          </section>

          <section className="staff-preview-section">
            <h3>Emergency contact</h3>
            <div className="staff-preview-grid">
              <EmployeePreviewField label="Name" value={display(details.emergency_contact_name)} />
              <EmployeePreviewField label="Relationship" value={display(details.emergency_contact_relationship)} />
              <EmployeePreviewField label="Phone" value={display(details.emergency_contact_phone)} />
            </div>
          </section>

          <section className="staff-preview-section">
            <h3>Employment</h3>
            <div className="staff-preview-grid">
              <EmployeePreviewField label="Department" value={display(details.department)} />
              <EmployeePreviewField label="Position" value={display(details.position)} />
              <EmployeePreviewField label="Employment type" value={display(details.employment_type.replaceAll('_', ' '))} />
              <EmployeePreviewField label="Reporting manager" value={display(details.reporting_manager)} />
              <EmployeePreviewField label="Date hired" value={date(details.date_hired)} />
              <EmployeePreviewField label="Contract start" value={date(details.contract_start_date)} />
              <EmployeePreviewField label="Contract end" value={date(details.contract_end_date)} />
              <EmployeePreviewField label="Probation" value={details.probation_months === null ? '—' : `${details.probation_months} months`} />
              <EmployeePreviewField label="Work location" value={display(details.work_location)} />
              <EmployeePreviewField label="Employee category" value={display(details.employee_category)} />
              <EmployeePreviewField label="Scheduled workdays" value={details.scheduled_weekdays.map((day) => weekdayNames[day]).filter(Boolean).join(', ') || '—'} />
            </div>
          </section>

          <section className="staff-preview-section">
            <h3>Pay and payment details</h3>
            <div className="staff-preview-grid">
              <EmployeePreviewField label="Pay basis" value={details.pay_basis === 'daily' ? 'Daily' : 'Monthly'} />
              <EmployeePreviewField
                label={details.pay_basis === 'daily' ? 'Daily rate' : 'Monthly salary'}
                value={formatUGX(Number(details.pay_basis === 'daily' ? details.daily_rate_ugx : details.basic_salary_ugx))}
              />
              <EmployeePreviewField label="Payment method" value={display(details.payment_method?.replaceAll('_', ' '))} />
              <EmployeePreviewField label="Bank" value={display(details.bank_name)} />
              <EmployeePreviewField label="Account holder" value={display(details.bank_account_name)} />
              <EmployeePreviewField label="Bank account number" value={display(details.bank_account_number)} />
              <EmployeePreviewField label="Mobile money provider" value={display(details.mobile_money_provider)} />
              <EmployeePreviewField label="Mobile money number" value={display(details.mobile_money_number)} />
              <EmployeePreviewField label="Login account" value={display(details.linked_account)} />
            </div>
          </section>

          {details.assignment_history?.length ? (
            <section className="staff-preview-section">
              <h3>Department and position history</h3>
              <div className="staff-history-list">
                {details.assignment_history.map((assignment) => (
                  <article key={assignment.id}>
                    <strong>{assignment.previous_department || 'Unassigned'} · {assignment.previous_position || 'No position'} → {assignment.new_department || 'Unassigned'} · {assignment.new_position || 'No position'}</strong>
                    <small>{new Date(assignment.changed_at).toLocaleString()} · {assignment.actor}{assignment.reason ? ` · ${assignment.reason}` : ''}</small>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <div className="staff-preview-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Close</button>
            <button type="button" className="button button-primary" onClick={onEdit}><Pencil size={14} /> Edit employee</button>
          </div>
        </div>
      ) : null}
    </Modal>
  )
}

function EmployeePreviewField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  )
}

function EmployeeModal({
  token,
  employee,
  departments,
  positions,
  employees,
  onClose,
  onSaved,
}: {
  token: string
  employee: StaffEmployee | null
  departments: StaffDepartment[]
  positions: StaffPosition[]
  employees: StaffEmployee[]
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<EmployeeFormData>(blankEmployeeForm)
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState('')
  const [loading, setLoading] = useState(Boolean(employee))
  const [detailsError, setDetailsError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [assignmentReason, setAssignmentReason] = useState('')
  const [assignmentHistory, setAssignmentHistory] = useState<StaffEmployee['assignment_history']>([])
  const [accountOptions, setAccountOptions] = useState<StaffAccountLinkOption[]>([])
  const [canLinkAccounts, setCanLinkAccounts] = useState(false)
  const [accountOptionsLoading, setAccountOptionsLoading] = useState(true)
  const [accountOptionsError, setAccountOptionsError] = useState('')

  useEffect(() => {
    if (!profilePhotoFile) {
      setProfilePhotoPreview('')
      return
    }
    const previewUrl = URL.createObjectURL(profilePhotoFile)
    setProfilePhotoPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [profilePhotoFile])

  useEffect(() => {
    let active = true
    api.staffAccountLinkOptions(token)
      .then((result) => {
        if (!active) return
        setCanLinkAccounts(result.can_link_accounts)
        setAccountOptions(result.accounts)
      })
      .catch((requestError: unknown) => {
        if (active) setAccountOptionsError(requestError instanceof Error ? requestError.message : 'Could not load login account options.')
      })
      .finally(() => { if (active) setAccountOptionsLoading(false) })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    let active = true
    if (!employee) {
      return () => { active = false }
    }
    api.staffEmployee(token, employee.id)
      .then((record) => {
        if (!active) return
        const nameParts = record.name.trim().split(/\s+/)
        const { assignment_history: history, ...employeeRecord } = record
        setForm({
          ...blankEmployeeForm(),
          ...employeeRecord,
          user_id: record.user_id ? String(record.user_id) : '',
          first_name: record.first_name || nameParts[0] || '',
          last_name: record.last_name || nameParts.slice(1).join(' '),
          date_of_birth: record.date_of_birth ?? '',
          national_id: record.national_id ?? '',
          address: record.address ?? '',
          emergency_contact_name: record.emergency_contact_name ?? '',
          emergency_contact_relationship: record.emergency_contact_relationship ?? '',
          emergency_contact_phone: record.emergency_contact_phone ?? '',
          department_id: record.department_id ? String(record.department_id) : '',
          position_id: record.position_id ? String(record.position_id) : '',
          reporting_manager_id: record.reporting_manager_id ? String(record.reporting_manager_id) : '',
          probation_months: record.probation_months === null ? '' : String(record.probation_months ?? ''),
          scheduled_weekdays: record.scheduled_weekdays ?? [],
          bank_name: record.bank_name ?? '',
          bank_account_name: record.bank_account_name ?? '',
          bank_account_number: record.bank_account_number ?? '',
          mobile_money_provider: record.mobile_money_provider ?? '',
          mobile_money_number: record.mobile_money_number ?? '',
          payment_method: record.payment_method ?? '',
        })
        setAssignmentHistory(history ?? [])
      })
      .catch((requestError: unknown) => setDetailsError(requestError instanceof Error ? requestError.message : 'Could not load employee details.'))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, employee])

  const setField = (field: keyof EmployeeFormData, value: string | boolean) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.scheduled_weekdays.length) {
      setError('Choose at least one scheduled workday before saving.')
      return
    }
    if (form.pay_basis === 'daily' && Number(form.daily_rate_ugx) <= 0) {
      setError('Enter a daily rate greater than zero for daily-paid employees.')
      return
    }
    setSaving(true)
    setError('')
    try {
      if (employee) {
        await api.updateStaffEmployee(
          token,
          employee.id,
          { ...form, assignment_reason: assignmentReason },
          profilePhotoFile ?? undefined,
        )
      } else {
        await api.createStaffEmployee(token, form, profilePhotoFile ?? undefined)
      }
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save employee record.')
    } finally {
      setSaving(false)
    }
  }

  const availablePositions = positions.filter((position) => String(position.department_id) === form.department_id)
  const selectedAccount = accountOptions.find((account) => String(account.id) === form.user_id)

  return (
    <Modal className="staff-employee-modal" title={employee ? 'Edit employee record' : 'Add employee'} subtitle="Employee details are shared with the existing payroll workspace." onClose={onClose}>
      {loading ? <LoadingState label="Loading employee details…" /> : detailsError ? <ErrorState message={detailsError} /> : (
        <form className="editor-form staff-form" onSubmit={(event) => void submit(event)}>
          <section className="staff-form-section staff-profile-photo-section">
            <h3>Employee photo</h3>
            <div className="staff-profile-photo-editor">
              <div className="staff-profile-photo-preview">
                {profilePhotoPreview || form.profile_photo_url
                  ? <img src={profilePhotoPreview || form.profile_photo_url} alt={`${form.first_name || 'Employee'} profile`} />
                  : <span aria-hidden="true">{`${form.first_name[0] ?? ''}${form.last_name[0] ?? ''}`.toUpperCase() || 'E'}</span>}
              </div>
              <div className="staff-profile-photo-controls">
                <label className="button button-outline staff-profile-photo-upload">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0]
                      if (!file) return
                      if (file.size > 10 * 1024 * 1024) {
                        setError('Images must be 10 MB or smaller.')
                        event.currentTarget.value = ''
                        return
                      }
                      setError('')
                      setProfilePhotoFile(file)
                    }}
                  />
                  Upload image
                </label>
                <small>PNG, JPEG, or WebP. Maximum size: 10 MB.</small>
              </div>
            </div>
          </section>
          <section className="staff-form-section">
            <h3>Personal information</h3>
            <div className="form-grid">
              <FormField label="First name"><input required value={form.first_name} onChange={(event) => setField('first_name', event.target.value)} /></FormField>
              <FormField label="Middle name"><input value={form.middle_name} onChange={(event) => setField('middle_name', event.target.value)} /></FormField>
              <FormField label="Last name"><input value={form.last_name} onChange={(event) => setField('last_name', event.target.value)} /></FormField>
              <FormField label="Employee number"><input required value={form.employee_number} onChange={(event) => setField('employee_number', event.target.value)} /></FormField>
              <FormField label="Date of birth"><input type="date" value={form.date_of_birth} onChange={(event) => setField('date_of_birth', event.target.value)} /></FormField>
              <FormField label="Gender"><select value={form.gender} onChange={(event) => setField('gender', event.target.value)}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="prefer_not_to_say">Prefer not to say</option></select></FormField>
              <FormField label="Nationality"><input value={form.nationality} onChange={(event) => setField('nationality', event.target.value)} /></FormField>
              <FormField label="National ID"><input value={form.national_id} onChange={(event) => setField('national_id', event.target.value)} /></FormField>
              <FormField label="Phone"><input type="tel" value={form.phone} onChange={(event) => setField('phone', event.target.value)} /></FormField>
              <FormField label="Email"><input type="email" value={form.email} onChange={(event) => setField('email', event.target.value)} /></FormField>
              <FormField className="staff-form-wide" label="Residential address"><textarea rows={2} value={form.address} onChange={(event) => setField('address', event.target.value)} /></FormField>
              <FormField label="Emergency contact name"><input value={form.emergency_contact_name} onChange={(event) => setField('emergency_contact_name', event.target.value)} /></FormField>
              <FormField label="Relationship"><input value={form.emergency_contact_relationship} onChange={(event) => setField('emergency_contact_relationship', event.target.value)} /></FormField>
              <FormField label="Emergency contact phone"><input type="tel" value={form.emergency_contact_phone} onChange={(event) => setField('emergency_contact_phone', event.target.value)} /></FormField>
            </div>
          </section>
          <section className="staff-form-section">
            <h3>Employment details</h3>
            <div className="form-grid">
              <FormField label="Department"><select value={form.department_id} onChange={(event) => { setField('department_id', event.target.value); setField('position_id', '') }}><option value="">Unassigned</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}{employee && departments.every((department) => String(department.id) !== form.department_id) && form.department_id && <option value={form.department_id}>{employee.department} (Inactive — current)</option>}</select></FormField>
              <FormField label="Job position"><select value={form.position_id} onChange={(event) => setField('position_id', event.target.value)}><option value="">Select position</option>{availablePositions.map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}{employee && form.position_id && availablePositions.every((position) => String(position.id) !== form.position_id) && <option value={form.position_id}>{employee.position} (Inactive — current)</option>}</select></FormField>
              <FormField label="Employment type"><select value={form.employment_type} onChange={(event) => { const employmentType = event.target.value; setField('employment_type', employmentType); setField('pay_basis', employmentType === 'casual' ? 'daily' : 'monthly') }}><option value="permanent">Permanent</option><option value="contract">Contract</option><option value="casual">Casual</option><option value="seasonal">Seasonal</option><option value="intern">Intern</option></select></FormField>
              <FormField label="Reporting manager"><select value={form.reporting_manager_id} onChange={(event) => setField('reporting_manager_id', event.target.value)}><option value="">None</option>{employees.filter((item) => item.id !== employee?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField>
              <FormField label="Date hired"><input type="date" value={form.date_hired} onChange={(event) => setField('date_hired', event.target.value)} /></FormField>
              <FormField label="Contract start"><input type="date" value={form.contract_start_date} onChange={(event) => setField('contract_start_date', event.target.value)} /></FormField>
              <FormField label="Contract end"><input type="date" value={form.contract_end_date} onChange={(event) => setField('contract_end_date', event.target.value)} /></FormField>
              <FormField label="Probation (months)"><input type="number" min="0" max="120" value={form.probation_months} onChange={(event) => setField('probation_months', event.target.value)} /></FormField>
              <FormField label="Work location"><input value={form.work_location} onChange={(event) => setField('work_location', event.target.value)} /></FormField>
              <FormField label="Employee category"><input value={form.employee_category} onChange={(event) => setField('employee_category', event.target.value)} /></FormField>
              <FormField label="Pay basis"><select value={form.pay_basis} onChange={(event) => setField('pay_basis', event.target.value)}><option value="monthly">Monthly salary</option><option value="daily">Daily rate</option></select></FormField>
              {form.pay_basis === 'monthly'
                ? <FormField label="Monthly salary (UGX)"><input required type="number" min="0" step="0.01" value={form.basic_salary_ugx} onChange={(event) => setField('basic_salary_ugx', event.target.value)} /></FormField>
                : <FormField label="Agreed daily rate (UGX)"><input required type="number" min="0.01" step="0.01" value={form.daily_rate_ugx} onChange={(event) => setField('daily_rate_ugx', event.target.value)} /></FormField>}
              <FormField className="staff-form-wide" label="Scheduled workdays">
                <div className="staff-weekday-options">
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day, index) => (
                    <label key={day}>
                      <input
                        type="checkbox"
                        checked={form.scheduled_weekdays.includes(index)}
                        onChange={(event) => setForm((current) => ({
                          ...current,
                          scheduled_weekdays: event.target.checked
                            ? [...current.scheduled_weekdays, index].sort()
                            : current.scheduled_weekdays.filter((value) => value !== index),
                        }))}
                      />
                      {day}
                    </label>
                  ))}
                </div>
                <small>Only selected weekdays are expected workdays. Payroll cannot be previewed until attendance is recorded for each scheduled day in the month.</small>
              </FormField>
              <FormField label="Payment method"><select value={form.payment_method} onChange={(event) => setField('payment_method', event.target.value)}><option value="">Not specified</option><option value="bank">Bank</option><option value="mobile_money">Mobile money</option><option value="cash">Cash</option></select></FormField>
              {employee && <FormField className="staff-form-wide" label="Assignment change reason (optional)"><input maxLength={255} value={assignmentReason} onChange={(event) => setAssignmentReason(event.target.value)} placeholder="e.g. Promotion, transfer, or role change" /></FormField>}
            </div>
          </section>
          <section className="staff-form-section">
            <h3>Login account</h3>
            {accountOptionsError ? <ErrorState message={accountOptionsError} /> : accountOptionsLoading ? (
              <p>Loading login account options…</p>
            ) : canLinkAccounts ? (
              <>
                <FormField label="Existing staff login">
                  <select value={form.user_id} onChange={(event) => setField('user_id', event.target.value)}>
                    <option value="">No login account linked</option>
                    {accountOptions.map((account) => {
                      const linkedElsewhere = account.linked_employee && account.linked_employee.employee_id !== employee?.id
                      return (
                        <option key={account.id} value={account.id} disabled={Boolean(linkedElsewhere)}>
                          {account.name} · {account.username}{linkedElsewhere ? ` (linked to ${account.linked_employee?.employee_name})` : ''}
                        </option>
                      )
                    })}
                  </select>
                  {selectedAccount && <small>{selectedAccount.email || 'No email address on the login account.'}</small>}
                  <small>Link this employee to an existing login to enable staff messaging and calls. This does not create an account.</small>
                </FormField>
              </>
            ) : (
              <p>{employee?.linked_account ? `Linked to ${employee.linked_account}. ` : ''}Only a superuser can link or change login accounts.</p>
            )}
          </section>
          {employee && assignmentHistory?.length ? (
            <section className="staff-form-section">
              <h3>Department & position history</h3>
              <div className="staff-history-list">
                {assignmentHistory.map((assignment) => (
                  <article key={assignment.id}>
                    <strong>{assignment.previous_department || 'Unassigned'} · {assignment.previous_position || 'No position'} → {assignment.new_department || 'Unassigned'} · {assignment.new_position || 'No position'}</strong>
                    <small>{new Date(assignment.changed_at).toLocaleString()} · {assignment.actor}{assignment.reason ? ` · ${assignment.reason}` : ''}</small>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
          <section className="staff-form-section">
            <h3>Restricted payment details</h3>
            <div className="form-grid">
              <FormField label="Bank"><input value={form.bank_name} onChange={(event) => setField('bank_name', event.target.value)} /></FormField>
              <FormField label="Account holder"><input value={form.bank_account_name} onChange={(event) => setField('bank_account_name', event.target.value)} /></FormField>
              <FormField label="Bank account number"><input value={form.bank_account_number} onChange={(event) => setField('bank_account_number', event.target.value)} /></FormField>
              <FormField label="Mobile money provider"><input value={form.mobile_money_provider} onChange={(event) => setField('mobile_money_provider', event.target.value)} /></FormField>
              <FormField label="Mobile money number"><input type="tel" value={form.mobile_money_number} onChange={(event) => setField('mobile_money_number', event.target.value)} /></FormField>
            </div>
          </section>
          {employee && <label className="staff-active-toggle"><input type="checkbox" checked={form.is_active} onChange={(event) => setField('is_active', event.target.checked)} /> Employee is active</label>}
          {error && <ErrorState message={error} />}
          <div className="staff-form-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : employee ? 'Save changes' : 'Add employee'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function DepartmentModal({
  token,
  department,
  employees,
  onClose,
  onSaved,
}: {
  token: string
  department: StaffDepartment | null
  employees: StaffEmployee[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(department?.name ?? '')
  const [code, setCode] = useState(department?.code ?? '')
  const [description, setDescription] = useState(department?.description ?? '')
  const [managerId, setManagerId] = useState(department?.manager_id ? String(department.manager_id) : '')
  const [isActive, setIsActive] = useState(department?.is_active ?? true)
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(Boolean(department?.code))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const departmentCode = codeManuallyEdited ? code : toOrganizationCode(name)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (department?.is_active && !isActive) {
      const warning = `Deactivate ${department.name}?\n\n${department.employee_count} employee(s), including ${department.active_employee_count} active, and ${department.position_count} position(s) are assigned. Active employees must be reassigned first; historical assignments remain intact.`
      if (department.active_employee_count > 0) {
        setError(warning)
        return
      }
      if (!window.confirm(warning)) return
    }
    setSaving(true)
    setError('')
    try {
      const input = { name, code: departmentCode, description, manager_id: managerId || null, is_active: isActive }
      if (department) await api.updateStaffDepartment(token, department.id, input)
      else await api.createStaffDepartment(token, input)
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save department.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={department ? 'Edit department' : 'Add department'} subtitle="Departments are shared with finance reporting." onClose={onClose}>
      <form className="editor-form staff-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Department name"><input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Department code"><input required maxLength={32} value={departmentCode} onChange={(event) => { setCode(event.target.value.toUpperCase()); setCodeManuallyEdited(Boolean(event.target.value)) }} /><small>Generated from the department name. You can edit it.</small></FormField>
          <FormField label="Department manager"><select value={managerId} onChange={(event) => setManagerId(event.target.value)}><option value="">Not assigned</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></FormField>
          <FormField className="staff-form-wide" label="Description"><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></FormField>
        </div>
        <label className="staff-active-toggle"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> Department is active</label>
        {error && <ErrorState message={error} />}
        <div className="staff-form-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : department ? 'Save changes' : 'Add department'}</button></div>
      </form>
    </Modal>
  )
}

function PositionModal({
  token,
  position,
  departments,
  positions,
  onClose,
  onSaved,
}: {
  token: string
  position: StaffPosition | null
  departments: StaffDepartment[]
  positions: StaffPosition[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(position?.name ?? '')
  const [departmentId, setDepartmentId] = useState(position ? String(position.department_id) : '')
  const [code, setCode] = useState(position?.code ?? '')
  const [jobDescription, setJobDescription] = useState(position?.job_description ?? '')
  const [responsibilities, setResponsibilities] = useState(position?.responsibilities ?? '')
  const [reportsToId, setReportsToId] = useState(position?.reports_to_id ? String(position.reports_to_id) : '')
  const [isActive, setIsActive] = useState(position?.is_active ?? true)
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(Boolean(position?.code))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const departmentCode = departments.find((row) => String(row.id) === departmentId)?.code ?? ''
  const positionCode = codeManuallyEdited
    ? code
    : toOrganizationCode(`${departmentCode}_${name}`)

  const availableSupervisors = positions.filter((row) =>
    String(row.department_id) === departmentId
    && row.id !== position?.id
    && (row.is_active || row.id === position?.reports_to_id))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (position?.is_active && !isActive) {
      const warning = `Deactivate ${position.name}?\n\n${position.employee_count} employee(s), including ${position.active_employee_count} active, and ${position.active_reporting_position_count} active reporting position(s) are assigned. Reassign active employees and update reporting positions first.`
      if (position.active_employee_count > 0 || position.active_reporting_position_count > 0) {
        setError(warning)
        return
      }
      if (!window.confirm(warning)) return
    }
    setSaving(true)
    setError('')
    try {
      const input = {
        name,
        code: positionCode,
        department_id: departmentId,
        job_description: jobDescription,
        responsibilities,
        reports_to_id: reportsToId || null,
        is_active: isActive,
      }
      if (position) await api.updateStaffPosition(token, position.id, input)
      else await api.createStaffPosition(token, input)
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save position.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={position ? 'Edit position' : 'Add position'} subtitle="Define positions within each department." onClose={onClose}>
      <form className="editor-form staff-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Position title"><input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Position code"><input maxLength={32} value={positionCode} onChange={(event) => { setCode(event.target.value.toUpperCase()); setCodeManuallyEdited(Boolean(event.target.value)) }} /><small>Generated from the department and title. You can edit it.</small></FormField>
          <FormField label="Department"><select required value={departmentId} onChange={(event) => { setDepartmentId(event.target.value); setReportsToId('') }}><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}{department.is_active ? '' : ' (Inactive)'}</option>)}</select></FormField>
          <FormField label="Reports to"><select value={reportsToId} onChange={(event) => setReportsToId(event.target.value)}><option value="">No reporting position</option>{availableSupervisors.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField className="staff-form-wide" label="Job description"><textarea rows={2} value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} /></FormField>
          <FormField className="staff-form-wide" label="Key responsibilities"><textarea rows={3} value={responsibilities} onChange={(event) => setResponsibilities(event.target.value)} /></FormField>
        </div>
        <label className="staff-active-toggle"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> Position is active</label>
        {error && <ErrorState message={error} />}
        <div className="staff-form-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : position ? 'Save changes' : 'Add position'}</button></div>
      </form>
    </Modal>
  )
}

function OrganizationDetailModal({
  token,
  detail,
  onClose,
  onEdit,
}: {
  token: string
  detail: { kind: 'department' | 'position'; id: number }
  onClose: () => void
  onEdit: () => void
}) {
  const [record, setRecord] = useState<StaffDepartmentDetails | StaffPositionDetails | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const request = detail.kind === 'department'
      ? api.staffDepartment(token, detail.id)
      : api.staffPosition(token, detail.id)
    request
      .then((result) => { if (active) setRecord(result) })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load organization details.')
      })
    return () => { active = false }
  }, [token, detail.kind, detail.id])

  const title = record
    ? `${record.name} · ${record.code}`
    : detail.kind === 'department' ? 'Department details' : 'Position details'

  return (
    <Modal title={title} subtitle={detail.kind === 'department' ? 'Department profile and assigned workforce.' : 'Position profile and assigned employees.'} onClose={onClose}>
      {!record && !error ? <LoadingState label="Loading organization details…" /> : error ? <ErrorState message={error} /> : record && (
        <div className="staff-detail-content">
          <div className="staff-detail-summary">
            <div><small>Status</small><StatusPill status={record.is_active ? 'active' : 'inactive'} /></div>
            <div><small>Employees assigned</small><strong>{record.employee_count}</strong></div>
            <div><small>Created</small><strong>{new Date(record.created_at).toLocaleDateString()}</strong></div>
            <div><small>Last updated</small><strong>{new Date(record.updated_at).toLocaleDateString()}</strong></div>
          </div>
          {detail.kind === 'department' && 'description' in record ? (
            <>
              <section className="staff-form-section">
                <h3>Department information</h3>
                <p>{record.description || 'No department description has been added.'}</p>
                <p><strong>Department manager:</strong> {record.manager || 'Not assigned'}</p>
                <p><strong>Active positions:</strong> {record.active_position_count} of {record.position_count}</p>
              </section>
              <section className="staff-form-section">
                <h3>Employees ({record.employees.length})</h3>
                {record.employees.length ? <div className="staff-detail-list">{record.employees.map((employee) => <div key={employee.id}><strong>{employee.name}</strong><span>{employee.employee_number} · {employee.position || 'No position'}</span><StatusPill status={employee.is_active ? 'active' : 'inactive'} /></div>)}</div> : <p>No employees are assigned to this department.</p>}
              </section>
              <section className="staff-form-section">
                <h3>Positions ({record.positions.length})</h3>
                {record.positions.length ? <div className="staff-detail-list">{record.positions.map((position) => <div key={position.id}><strong>{position.name}</strong><span>{position.code} · {position.employee_count} employee(s)</span><StatusPill status={position.is_active ? 'active' : 'inactive'} /></div>)}</div> : <p>No positions are configured for this department.</p>}
              </section>
              <OrganizationHistory rows={record.history} />
            </>
          ) : detail.kind === 'position' && 'job_description' in record ? (
            <>
              <section className="staff-form-section">
                <h3>Position information</h3>
                <p><strong>Department:</strong> {record.department}</p>
                <p><strong>Reports to:</strong> {record.reports_to || 'Not specified'}</p>
                <p>{record.job_description || 'No job description has been added.'}</p>
                <p><strong>Responsibilities:</strong> {record.responsibilities || 'Not specified'}</p>
              </section>
              <section className="staff-form-section">
                <h3>Assigned employees ({record.employees.length})</h3>
                {record.employees.length ? <div className="staff-detail-list">{record.employees.map((employee) => <div key={employee.id}><strong>{employee.name}</strong><span>{employee.employee_number}</span><StatusPill status={employee.is_active ? 'active' : 'inactive'} /></div>)}</div> : <p>No employees are assigned to this position.</p>}
              </section>
              <OrganizationHistory rows={record.history} />
            </>
          ) : null}
          <div className="staff-form-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Close</button>
            <button type="button" className="button button-primary" onClick={onEdit}><Pencil size={14} /> Edit details</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

function OrganizationHistory({ rows }: { rows: StaffDepartmentDetails['history'] }) {
  return (
    <section className="staff-form-section">
      <h3>Change history</h3>
      {rows.length ? (
        <div className="staff-history-list">
          {rows.map((row) => (
            <article key={row.id}>
              <strong>{row.action.replaceAll('_', ' ')}</strong>
              <small>{new Date(row.created_at).toLocaleString()} · {row.actor}</small>
            </article>
          ))}
        </div>
      ) : <p>No changes have been recorded.</p>}
    </section>
  )
}

function toOrganizationCode(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, 32)
    .replace(/_+$/g, '')
}
