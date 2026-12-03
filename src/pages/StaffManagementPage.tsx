import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Pencil, Plus, Search, Users } from 'lucide-react'
import { api } from '../api'
import type {
  StaffDepartment,
  StaffEmployee,
  StaffOverviewData,
  StaffPosition,
} from '../purchasingTypes'
import { EmptyState, ErrorState, FormField, LoadingState, Modal, PageHeading, StatusPill } from '../components/ui'
import { formatUGX } from '../utils'
import './StaffManagementPage.css'

type StaffTab = 'overview' | 'employees' | 'departments'

const staffTabs: Array<{ value: StaffTab; label: string }> = [
  { value: 'overview', label: 'Staff overview' },
  { value: 'employees', label: 'Employee records' },
  { value: 'departments', label: 'Departments & positions' },
]

type EmployeeFormData = {
  first_name: string
  middle_name: string
  last_name: string
  employee_number: string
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
  basic_salary_ugx: string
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
  basic_salary_ugx: '0',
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
}: {
  token: string
  notify: (message: string) => void
}) {
  const [tab, setTab] = useState<StaffTab>('overview')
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
  const [departmentModalOpen, setDepartmentModalOpen] = useState(false)
  const [departmentToEdit, setDepartmentToEdit] = useState<StaffDepartment | null>(null)
  const [positionModalOpen, setPositionModalOpen] = useState(false)
  const [positionToEdit, setPositionToEdit] = useState<StaffPosition | null>(null)

  useEffect(() => {
    let active = true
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
  }, [token, refreshKey])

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

  return (
    <div className="staff-page">
      <PageHeading
        eyebrow="PEOPLE & OPERATIONS"
        title="Staff Management"
        description="Manage employee records, departments and positions from one workspace."
        action={
          <div className="staff-tabs" role="tablist" aria-label="Staff management sections">
            {staffTabs.map((item) => (
              <button
                type="button"
                role="tab"
                aria-selected={tab === item.value}
                key={item.value}
                onClick={() => setTab(item.value)}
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
                        <tr key={employee.id}>
                          <td><strong>{employee.name}</strong><small>{employee.employee_number}</small></td>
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
            <section className="staff-organization">
              <section className="staff-panel">
                <div className="staff-panel-heading">
                  <div><span className="staff-eyebrow">ORGANIZATION</span><h2>Departments</h2></div>
                  <button type="button" className="button button-primary" onClick={() => setDepartmentModalOpen(true)}><Plus size={15} /> Add department</button>
                </div>
                {departments.length ? (
                  <div className="table-wrap staff-table-wrap">
                    <table className="data-table staff-table">
                      <thead><tr><th>Department</th><th>Manager</th><th>Employees</th><th>Positions</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>{departments.map((department) => (
                        <tr key={department.id}>
                          <td><strong>{department.name}</strong><small>{department.code}</small></td>
                          <td>{department.manager || '—'}</td>
                          <td>{department.employee_count}</td>
                          <td>{department.position_count}</td>
                          <td><StatusPill status={department.is_active ? 'active' : 'inactive'} /></td>
                          <td><button type="button" className="button button-outline button-small" onClick={() => { setDepartmentToEdit(department); setDepartmentModalOpen(true) }}><Pencil size={13} /> Edit</button></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <EmptyState title="No departments configured" description="Create departments that reflect how the resort is organized." />}
              </section>

              <section className="staff-panel">
                <div className="staff-panel-heading">
                  <div><span className="staff-eyebrow">JOB CATALOG</span><h2>Positions</h2></div>
                  <button type="button" className="button button-primary" onClick={() => setPositionModalOpen(true)} disabled={!departments.some((department) => department.is_active)}><Plus size={15} /> Add position</button>
                </div>
                {positions.length ? (
                  <div className="table-wrap staff-table-wrap">
                    <table className="data-table staff-table">
                      <thead><tr><th>Position</th><th>Department</th><th>Employees</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>{positions.map((position) => (
                        <tr key={position.id}>
                          <td><strong>{position.name}</strong><small>{position.responsibilities || 'No responsibilities defined'}</small></td>
                          <td>{position.department}</td>
                          <td>{position.employee_count}</td>
                          <td><StatusPill status={position.is_active ? 'active' : 'inactive'} /></td>
                          <td><button type="button" className="button button-outline button-small" onClick={() => { setPositionToEdit(position); setPositionModalOpen(true) }}><Pencil size={13} /> Edit</button></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <EmptyState title="No positions configured" description="Create job positions and link them to departments." />}
              </section>
            </section>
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
      {departmentModalOpen && (
        <DepartmentModal
          token={token}
          department={departmentToEdit}
          employees={employees.filter((employee) => employee.is_active)}
          onClose={closeDepartmentModal}
          onSaved={() => refresh(departmentToEdit ? 'Department updated.' : 'Department created.')}
        />
      )}
      {positionModalOpen && (
        <PositionModal
          token={token}
          position={positionToEdit}
          departments={departments.filter((department) => department.is_active)}
          onClose={closePositionModal}
          onSaved={() => refresh(positionToEdit ? 'Position updated.' : 'Position created.')}
        />
      )}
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
  const [loading, setLoading] = useState(Boolean(employee))
  const [detailsError, setDetailsError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    if (!employee) {
      return () => { active = false }
    }
    api.staffEmployee(token, employee.id)
      .then((record) => {
        if (!active) return
        const nameParts = record.name.trim().split(/\s+/)
        setForm({
          ...blankEmployeeForm(),
          ...record,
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
          bank_name: record.bank_name ?? '',
          bank_account_name: record.bank_account_name ?? '',
          bank_account_number: record.bank_account_number ?? '',
          mobile_money_provider: record.mobile_money_provider ?? '',
          mobile_money_number: record.mobile_money_number ?? '',
          payment_method: record.payment_method ?? '',
        })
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
    setSaving(true)
    setError('')
    try {
      if (employee) await api.updateStaffEmployee(token, employee.id, form)
      else await api.createStaffEmployee(token, form)
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save employee record.')
    } finally {
      setSaving(false)
    }
  }

  const availablePositions = positions.filter((position) => String(position.department_id) === form.department_id)

  return (
    <Modal className="staff-employee-modal" title={employee ? 'Edit employee record' : 'Add employee'} subtitle="Employee details are shared with the existing payroll workspace." onClose={onClose}>
      {loading ? <LoadingState label="Loading employee details…" /> : detailsError ? <ErrorState message={detailsError} /> : (
        <form className="editor-form staff-form" onSubmit={(event) => void submit(event)}>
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
              <FormField label="Department"><select value={form.department_id} onChange={(event) => { setField('department_id', event.target.value); setField('position_id', '') }}><option value="">Unassigned</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
              <FormField label="Job position"><select value={form.position_id} onChange={(event) => setField('position_id', event.target.value)}><option value="">Select position</option>{availablePositions.map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}</select></FormField>
              <FormField label="Employment type"><select value={form.employment_type} onChange={(event) => setField('employment_type', event.target.value)}><option value="permanent">Permanent</option><option value="contract">Contract</option><option value="casual">Casual</option><option value="seasonal">Seasonal</option><option value="intern">Intern</option></select></FormField>
              <FormField label="Reporting manager"><select value={form.reporting_manager_id} onChange={(event) => setField('reporting_manager_id', event.target.value)}><option value="">None</option>{employees.filter((item) => item.id !== employee?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField>
              <FormField label="Date hired"><input type="date" value={form.date_hired} onChange={(event) => setField('date_hired', event.target.value)} /></FormField>
              <FormField label="Contract start"><input type="date" value={form.contract_start_date} onChange={(event) => setField('contract_start_date', event.target.value)} /></FormField>
              <FormField label="Contract end"><input type="date" value={form.contract_end_date} onChange={(event) => setField('contract_end_date', event.target.value)} /></FormField>
              <FormField label="Probation (months)"><input type="number" min="0" max="120" value={form.probation_months} onChange={(event) => setField('probation_months', event.target.value)} /></FormField>
              <FormField label="Work location"><input value={form.work_location} onChange={(event) => setField('work_location', event.target.value)} /></FormField>
              <FormField label="Employee category"><input value={form.employee_category} onChange={(event) => setField('employee_category', event.target.value)} /></FormField>
              <FormField label="Basic salary reference (UGX)"><input required type="number" min="0" step="0.01" value={form.basic_salary_ugx} onChange={(event) => setField('basic_salary_ugx', event.target.value)} /></FormField>
              <FormField label="Payment method"><select value={form.payment_method} onChange={(event) => setField('payment_method', event.target.value)}><option value="">Not specified</option><option value="bank">Bank</option><option value="mobile_money">Mobile money</option><option value="cash">Cash</option></select></FormField>
            </div>
          </section>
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
  const [managerId, setManagerId] = useState(department?.manager_id ? String(department.manager_id) : '')
  const [isActive, setIsActive] = useState(department?.is_active ?? true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const input = { name, code, manager_id: managerId || null, is_active: isActive }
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
          <FormField label="Department name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Department code"><input required value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} /></FormField>
          <FormField label="Department manager"><select value={managerId} onChange={(event) => setManagerId(event.target.value)}><option value="">Not assigned</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></FormField>
        </div>
        {department && <label className="staff-active-toggle"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> Department is active</label>}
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
  onClose,
  onSaved,
}: {
  token: string
  position: StaffPosition | null
  departments: StaffDepartment[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(position?.name ?? '')
  const [departmentId, setDepartmentId] = useState(position ? String(position.department_id) : '')
  const [responsibilities, setResponsibilities] = useState(position?.responsibilities ?? '')
  const [isActive, setIsActive] = useState(position?.is_active ?? true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const input = { name, department_id: departmentId, responsibilities, is_active: isActive }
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
          <FormField label="Position name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Department"><select required value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
          <FormField className="staff-form-wide" label="Responsibilities"><textarea rows={3} value={responsibilities} onChange={(event) => setResponsibilities(event.target.value)} /></FormField>
        </div>
        {position && <label className="staff-active-toggle"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> Position is active</label>}
        {error && <ErrorState message={error} />}
        <div className="staff-form-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : position ? 'Save changes' : 'Add position'}</button></div>
      </form>
    </Modal>
  )
}
