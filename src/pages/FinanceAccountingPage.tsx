import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CalendarDays,
  CreditCard,
  Download,
  Landmark,
  Package,
  Plus,
  Receipt,
  RefreshCcw,
  Search,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { api } from '../api'
import type {
  FinanceAccountRow,
  FinanceAsset,
  FinanceCashAccount,
  FinanceDeleteRecordType,
  FinanceEmployee,
  FinanceJournalEntry,
  FinanceLiability,
  FinanceOverviewData,
  FinancePayroll,
  FinancePayrollCalculation,
  FinancePayrollPreview,
  FinanceReport,
} from '../purchasingTypes'
import { EmptyState, ErrorState, FormField, LoadingState, Modal } from '../components/ui'
import { formatUGX } from '../utils'
import './FinanceAccountingPage.css'

type FinanceTab =
  | 'overview'
  | 'transactions'
  | 'income-expenses'
  | 'payroll'
  | 'farm'
  | 'cash'
  | 'receivables-payables'
  | 'assets-liabilities'
  | 'accounting'
  | 'reports'

const tabs: Array<{ value: FinanceTab; label: string }> = [
  { value: 'overview', label: 'Financial overview' },
  { value: 'transactions', label: 'Transactions' },
  { value: 'income-expenses', label: 'Income & expenses' },
  { value: 'payroll', label: 'Employees & payroll' },
  { value: 'farm', label: 'Farm & livestock' },
  { value: 'cash', label: 'Cash, bank & mobile money' },
  { value: 'receivables-payables', label: 'Receivables & payables' },
  { value: 'assets-liabilities', label: 'Assets & liabilities' },
  { value: 'accounting', label: 'Accounting records' },
  { value: 'reports', label: 'Financial reports' },
]

const overviewPerformanceMetrics = [
  { key: 'total_revenue', label: 'Total revenue', icon: ArrowUpRight, tone: 'income' },
  { key: 'total_operating_expenses', label: 'Operating expenses', icon: ArrowDownRight, tone: 'expense' },
  { key: 'net_profit', label: 'Net profit', icon: TrendingUp, tone: 'profit' },
  { key: 'gross_profit', label: 'Gross profit', icon: Banknote, tone: 'gross' },
] as const

const overviewPositionMetrics = [
  { key: 'cash_on_hand', label: 'Cash on hand', icon: Wallet },
  { key: 'accounts_receivable', label: 'Accounts receivable', icon: CreditCard },
  { key: 'accounts_payable', label: 'Accounts payable', icon: Receipt },
  { key: 'total_assets', label: 'Total assets', icon: Building2 },
  { key: 'total_liabilities', label: 'Total liabilities', icon: Landmark },
  { key: 'employee_salary_obligations', label: 'Salary obligations', icon: Users },
  { key: 'inventory_value', label: 'Inventory value', icon: Package },
  { key: 'outstanding_loans', label: 'Outstanding loans', icon: CreditCard },
] as const

const overviewChartSeries = [
  { key: 'income', label: 'Income', tone: 'income' },
  { key: 'expenses', label: 'Expenses', tone: 'expense' },
  { key: 'profit', label: 'Profit', tone: 'profit' },
] as const

function saveCsv(filename: string, headers: string[], rows: Array<Record<string, string | number>>) {
  const escape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((row) => headers.map((header) => escape(row[header])).join(',')),
  ].join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function FinanceAccountingPage({
  token,
  notify,
  accessiblePages,
  isSuperuser,
}: {
  token: string
  notify: (message: string) => void
  accessiblePages: string[]
  isSuperuser: boolean
}) {
  const availableTabs = useMemo(
    () => tabs.filter(({ value }) => (
      value === 'payroll'
        ? accessiblePages.includes('payroll')
        : accessiblePages.includes('finance')
    )),
    [accessiblePages],
  )
  const [tab, setTab] = useState<FinanceTab>(
    accessiblePages.includes('finance') ? 'overview' : 'payroll',
  )
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [overview, setOverview] = useState<FinanceOverviewData | null>(null)
  const [accounts, setAccounts] = useState<FinanceAccountRow[]>([])
  const [journal, setJournal] = useState<FinanceJournalEntry[]>([])
  const [transactions, setTransactions] = useState<Array<Record<string, string | number>>>([])
  const [cashAccounts, setCashAccounts] = useState<FinanceCashAccount[]>([])
  const [cashTransactions, setCashTransactions] = useState<Array<Record<string, string | number>>>([])
  const [assets, setAssets] = useState<FinanceAsset[]>([])
  const [liabilities, setLiabilities] = useState<FinanceLiability[]>([])
  const [employees, setEmployees] = useState<FinanceEmployee[]>([])
  const [payroll, setPayroll] = useState<FinancePayroll[]>([])
  const [farm, setFarm] = useState<{ livestock: Array<Record<string, string | number>>; production: Array<Record<string, string | number>> }>({ livestock: [], production: [] })
  const [departments, setDepartments] = useState<Array<{ id: number; name: string; code: string; is_active: boolean }>>([])
  const [periods, setPeriods] = useState<Array<Record<string, string | number>>>([])
  const [report, setReport] = useState<FinanceReport | null>(null)
  const [reportType, setReportType] = useState('trial_balance')
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number
    type: FinanceDeleteRecordType
    label: string
  } | null>(null)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)

  const [accountModal, setAccountModal] = useState(false)
  const [transactionModal, setTransactionModal] = useState(false)
  const [cashModal, setCashModal] = useState(false)
  const [assetModal, setAssetModal] = useState(false)
  const [liabilityModal, setLiabilityModal] = useState(false)
  const [payrollModal, setPayrollModal] = useState(false)
  const [payslipPayrollId, setPayslipPayrollId] = useState<number | ''>('')
  const [payslipEmployeeId, setPayslipEmployeeId] = useState<number | ''>('')
  const [payslipsDownloading, setPayslipsDownloading] = useState(false)
  const [farmModal, setFarmModal] = useState(false)

  useEffect(() => {
    if (!availableTabs.some((item) => item.value === tab)) {
      setTab(availableTabs[0]?.value ?? 'overview')
    }
  }, [availableTabs, tab])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const load = async () => {
      try {
        if (tab === 'overview') {
          setOverview(await api.financeOverview(token, start, end))
        } else if (tab === 'transactions' || tab === 'income-expenses') {
          setTransactions(await api.financeTransactions(token))
          setAccounts(await api.financeChartAccounts(token))
          setCashAccounts(await api.financeCashAccounts(token))
        } else if (tab === 'accounting') {
          setAccounts(await api.financeChartAccounts(token))
          setJournal(await api.financeJournal(token, { start, end, q: query }))
          setDepartments((await api.financeDepartmentsCategories(token)).departments)
          setPeriods(await api.financePeriods(token))
        } else if (tab === 'cash') {
          setAccounts(await api.financeChartAccounts(token))
          setCashAccounts(await api.financeCashAccounts(token))
          setCashTransactions(await api.financeCashTransactions(token))
        } else if (tab === 'assets-liabilities') {
          setAccounts(await api.financeChartAccounts(token))
          setAssets(await api.financeAssets(token))
          setLiabilities(await api.financeLiabilities(token))
          setCashAccounts(await api.financeCashAccounts(token))
        } else if (tab === 'payroll') {
          setEmployees(await api.financeEmployees(token))
          setPayroll(await api.financePayroll(token))
          setAccounts(await api.financeChartAccounts(token))
        } else if (tab === 'farm') {
          setFarm(await api.financeFarm(token))
          setAccounts(await api.financeChartAccounts(token))
        } else if (tab === 'reports') {
          setReport(await api.financeReport(token, reportType, start, end))
        } else if (tab === 'receivables-payables') {
          setReport(await api.financeReport(token, 'accounts_receivable', start, end))
        }
      } catch (requestError) {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : 'Could not load finance records.')
          if (tab === 'overview') setOverview(null)
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [token, tab, start, end, query, refreshKey, reportType])

  const periodControls = useMemo(() => (
    <div className="finance-period-bar">
      <div className="finance-period-title">
        <span className="finance-period-icon"><CalendarDays size={17} /></span>
        <div>
          <strong>Reporting period</strong>
          <span>Choose a date range</span>
        </div>
      </div>
      <div className="finance-toolbar">
        <label><span>From</span><input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label><span>To</span><input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <button type="button" className="button button-outline button-small" onClick={() => setRefreshKey((value) => value + 1)}>
          <RefreshCcw size={14} /> Refresh
        </button>
      </div>
    </div>
  ), [start, end])

  const reportRows = report?.rows ?? []
  const cashBalanceTotal = cashAccounts.reduce(
    (total, account) => total + (Number(account.current_balance_ugx) || 0),
    0,
  )
  const chartScale = Math.max(
    1,
    ...(overview?.chart ?? []).flatMap((row) =>
      overviewChartSeries.map((series) => Math.abs(Number(row[series.key]) || 0)),
    ),
  )
  const requestRecordDelete = (
    type: FinanceDeleteRecordType,
    id: number,
    label: string,
  ) => {
    setDeleteTarget({ type, id, label })
    setDeleteConfirmation('')
    setDeleteError('')
  }
  const confirmRecordDelete = async () => {
    if (!deleteTarget || deleteConfirmation !== 'DELETE' || deleting) return
    setDeleting(true)
    setDeleteError('')
    try {
      const result = await api.deleteFinanceRecord(
        token,
        deleteTarget.type,
        deleteTarget.id,
        deleteConfirmation,
      )
      setDeleteTarget(null)
      setRefreshKey((value) => value + 1)
      notify(
        `Deleted ${deleteTarget.label} and ${result.linked_records_deleted} linked ${
          result.linked_records_deleted === 1 ? 'record' : 'records'
        }.`,
      )
    } catch (requestError) {
      setDeleteError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not delete this finance record.',
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="finance-page">
      <div className="finance-heading">
        <span className="finance-heading-icon"><Landmark size={22} strokeWidth={1.8} /></span>
        <div className="finance-heading-copy">
          <span className="eyebrow">WORKSPACE / FINANCE</span>
          <h2>Finance &amp; Accounting</h2>
          <p>Actual accounting, cash, payroll, assets, farm and reporting records.</p>
        </div>
      </div>
      <div className="finance-tabs" role="tablist" aria-label="Finance workspace sections">
        {availableTabs.map((item) => (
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
      {periodControls}
      {error && (tab === 'overview' ? (
        <div className="finance-overview-error" role="alert">
          <span className="finance-overview-error-icon"><AlertCircle size={18} /></span>
          <div>
            <strong>Couldn’t load financial records</strong>
            <span>{error}</span>
          </div>
          <button type="button" className="button button-outline button-small" onClick={() => setRefreshKey((value) => value + 1)}>
            <RefreshCcw size={14} /> Try again
          </button>
        </div>
      ) : <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />)}
      {loading ? <LoadingState label="Loading financial records…" /> : (
        <>
          {tab === 'overview' && overview && (
            <section className="finance-overview">
              <div className="finance-overview-heading">
                <div>
                  <span className="finance-overview-eyebrow">FINANCIAL SNAPSHOT</span>
                  <h3>Performance at a glance</h3>
                  <p>Income and profitability for the selected reporting period.</p>
                </div>
              </div>

              <div className="finance-overview-primary-grid">
                {overviewPerformanceMetrics.map((metric) => {
                  const Icon = metric.icon
                  const value = Number(overview.cards[metric.key] || 0)
                  const negativeProfit = metric.key === 'net_profit' && value < 0
                  return (
                    <article
                      className={`finance-overview-card finance-overview-card--${metric.tone}${negativeProfit ? ' is-negative' : ''}`}
                      key={metric.key}
                    >
                      <div className="finance-overview-card-label">
                        <span>{metric.label}</span>
                        <span className="finance-overview-card-icon"><Icon size={17} strokeWidth={2} /></span>
                      </div>
                      <strong>{formatUGX(value)}</strong>
                      <small>Selected period</small>
                    </article>
                  )
                })}
              </div>

              <div className="finance-overview-section-heading">
                <div>
                  <h3>Financial position</h3>
                  <p>Cash, assets and outstanding obligations</p>
                </div>
              </div>
              <div className="finance-overview-position-grid">
                {overviewPositionMetrics.map((metric) => {
                  const Icon = metric.icon
                  return (
                    <article className="finance-position-card" key={metric.key}>
                      <span className="finance-position-icon"><Icon size={16} strokeWidth={1.9} /></span>
                      <div>
                        <span>{metric.label}</span>
                        <strong>{formatUGX(Number(overview.cards[metric.key] || 0))}</strong>
                      </div>
                    </article>
                  )
                })}
              </div>

              <div className="finance-chart-panel">
                <div className="finance-chart-panel-heading">
                  <div>
                    <span className="finance-overview-eyebrow">TREND</span>
                    <h3>Monthly income, expenses and profit</h3>
                    <p>Compare the recorded totals month by month.</p>
                  </div>
                  <div className="finance-chart-legend" aria-label="Chart legend">
                    {overviewChartSeries.map((series) => (
                      <span key={series.key} className={`finance-chart-legend-item is-${series.tone}`}>
                        <i />{series.label}
                      </span>
                    ))}
                  </div>
                </div>
                {overview.chart.length ? (
                  <div className="finance-monthly-chart">
                    <div className="finance-chart-head">
                      <span>Month</span>
                      {overviewChartSeries.map((series) => (
                        <span key={series.key} className={`finance-chart-legend-item is-${series.tone}`}>
                          <i />{series.label}
                        </span>
                      ))}
                    </div>
                    {overview.chart.map((row) => (
                      <div key={row.month} className="finance-overview-chart-row">
                        <strong className="finance-chart-month">{row.month}</strong>
                        {overviewChartSeries.map((series) => {
                          const value = Number(row[series.key]) || 0
                          const width = `${Math.abs(value) / chartScale * 100}%`
                          return (
                            <div className="finance-chart-cell" key={series.key}>
                              <span className="finance-chart-cell-label">{series.label}</span>
                              <strong className={value < 0 ? 'is-negative' : ''}>{formatUGX(value)}</strong>
                              <div className="finance-chart-track" aria-hidden="true">
                                <span
                                  className={`finance-chart-bar is-${series.tone}${value < 0 ? ' is-negative' : ''}`}
                                  style={{ width }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState title="No accounting activity" description="Posted journal entries will appear in the overview." />}
              </div>
            </section>
          )}

          {tab === 'transactions' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="TRANSACTIONS"
                title="Financial transactions"
                description="Review posted financial activity and its journal references."
              >
                <button type="button" className="button button-primary" onClick={() => setTransactionModal(true)}><Plus size={15} /> Record transaction</button>
              </FinanceTabHeading>
              <DataTable
                title="Transaction register"
                description="Transactions recorded in the finance workspace."
                headers={['Reference', 'Date', 'Description', 'Category', 'Amount', 'Status', 'Journal']}
                rows={transactions.map((row) => [
                  row.reference,
                  row.transaction_date,
                  row.description,
                  row.category,
                  formatUGX(Number(row.amount_ugx)),
                  row.status,
                  row.journal_reference,
                ])}
                recordIds={isSuperuser ? transactions.map((row) => Number(row.id)) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = transactions.find((item) => Number(item.id) === id)
                    requestRecordDelete('transaction', id, String(row?.reference || 'transaction'))
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'income-expenses' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="INCOME & EXPENSES"
                title="Income and expense activity"
                description="Review financial entries by category, amount and posting status."
              />
              <DataTable
                title="Income and expense register"
                description="Recorded activity, categories and posting status."
                headers={['Reference', 'Date', 'Description', 'Category', 'Amount', 'Status']}
                rows={transactions.map((row) => [
                  row.reference,
                  row.transaction_date,
                  row.description,
                  row.category,
                  formatUGX(Number(row.amount_ugx)),
                  row.status,
                ])}
                recordIds={isSuperuser ? transactions.map((row) => Number(row.id)) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = transactions.find((item) => Number(item.id) === id)
                    requestRecordDelete('transaction', id, String(row?.reference || 'transaction'))
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'payroll' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="PEOPLE & PAYROLL"
                title="Employees and payroll"
                description="Record attendance, review itemized pay calculations and post approved payroll."
              >
                <button type="button" className="button button-primary" onClick={() => setPayrollModal(true)}>Process payroll</button>
              </FinanceTabHeading>
              <div className="finance-payroll-payslip-tools">
                <label>
                  <span>Download approved payslips</span>
                  <select
                    value={payslipPayrollId}
                    onChange={(event) => {
                      setPayslipPayrollId(event.target.value ? Number(event.target.value) : '')
                      setPayslipEmployeeId('')
                    }}
                  >
                    <option value="">Select a payroll period</option>
                    {payroll.filter((row) => row.status === 'approved' || row.status === 'paid').map((row) => (
                      <option key={row.id} value={row.id}>{row.name} · {row.start_date}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Employee payslip</span>
                  <select
                    value={payslipEmployeeId}
                    onChange={(event) => setPayslipEmployeeId(event.target.value ? Number(event.target.value) : '')}
                    disabled={!payslipPayrollId}
                  >
                    <option value="">Select an employee</option>
                    {payroll.find((row) => row.id === payslipPayrollId)?.lines?.map((line) => (
                      <option key={line.employee_id} value={line.employee_id}>{line.employee_name}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button button-outline"
                  disabled={!payslipPayrollId || !payslipEmployeeId || payslipsDownloading}
                  onClick={() => {
                    if (!payslipPayrollId || !payslipEmployeeId) return
                    setPayslipsDownloading(true)
                    void api.downloadFinancePayrollPayslip(token, payslipPayrollId, payslipEmployeeId)
                      .then((blob) => {
                        const url = URL.createObjectURL(blob)
                        const link = document.createElement('a')
                        link.href = url
                        link.download = `payroll-payslip-${payslipPayrollId}-${payslipEmployeeId}.pdf`
                        link.click()
                        URL.revokeObjectURL(url)
                        notify('Payslip PDF downloaded.')
                      })
                      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Could not download payslips.'))
                      .finally(() => setPayslipsDownloading(false))
                  }}
                >
                  <Download size={15} /> {payslipsDownloading ? 'Preparing PDF…' : 'Download PDF'}
                </button>
              </div>
              <DataTable
                title="Employees"
                description="Pay basis, agreed rate and assigned schedule."
                headers={['Employee', 'Number', 'Department', 'Pay basis / rate', 'Scheduled days', 'Status']}
                rows={employees.map((row) => [
                  row.name,
                  row.employee_number,
                  row.department,
                  row.pay_basis === 'daily'
                    ? `${formatUGX(Number(row.daily_rate_ugx))} / day`
                    : `${formatUGX(Number(row.basic_salary_ugx))} / month`,
                  row.scheduled_weekdays.map((day) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day]).join(', ') || 'Schedule not set',
                  row.is_active ? 'Active' : 'Inactive',
                ])}
                recordIds={isSuperuser ? employees.map((row) => row.id) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = employees.find((item) => item.id === id)
                    requestRecordDelete('employee', id, row?.name || 'employee')
                  }
                  : undefined}
              />
              <DataTable
                title="Payroll periods"
                description="Approved payroll batches and their journal references."
                headers={['Period', 'Dates', 'Employees', 'Gross', 'Net', 'Status', 'Journal']}
                rows={payroll.map((row) => [row.name, `${row.start_date} – ${row.end_date}`, row.employees, formatUGX(Number(row.gross_ugx)), formatUGX(Number(row.net_ugx)), row.status, row.journal_reference])}
                recordIds={isSuperuser ? payroll.map((row) => row.id) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = payroll.find((item) => item.id === id)
                    requestRecordDelete('payroll', id, row?.name || 'payroll period')
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'farm' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="FARM & LIVESTOCK"
                title="Farm accounting"
                description="Track livestock assets and the financial value of farm production."
              >
                <button type="button" className="button button-primary" onClick={() => setFarmModal(true)}><Plus size={15} /> Add farm record</button>
              </FinanceTabHeading>
              <DataTable
                title="Livestock assets"
                description="Animals and groups held as farm assets."
                headers={Object.keys(farm.livestock[0] ?? { animal_or_group_name: '', tag_number: '', animal_type: '', purchase_price_ugx: '', carrying_value_ugx: '', status: '' })}
                rows={farm.livestock.map((row) => Object.keys(row).map((key) => key.endsWith('_ugx') ? formatUGX(Number(row[key])) : row[key]))}
                recordIds={isSuperuser ? farm.livestock.map((row) => Number(row.id)) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = farm.livestock.find((item) => Number(item.id) === id)
                    requestRecordDelete('livestock', id, String(row?.animal_or_group_name || 'livestock asset'))
                  }
                  : undefined}
              />
              <DataTable
                title="Production records"
                description="Recorded output quantities and associated production costs."
                headers={Object.keys(farm.production[0] ?? { production_date: '', product_name: '', quantity: '', unit: '', production_cost_ugx: '' })}
                rows={farm.production.map((row) => Object.keys(row).map((key) => key.endsWith('_ugx') ? formatUGX(Number(row[key])) : row[key]))}
                recordIds={isSuperuser ? farm.production.map((row) => Number(row.id)) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = farm.production.find((item) => Number(item.id) === id)
                    requestRecordDelete('production', id, String(row?.product_name || 'production record'))
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'cash' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="CASH & BANKING"
                title="Cash, bank and mobile money"
                description="Review account balances and the transactions moving through them."
              >
                <button type="button" className="button button-primary" onClick={() => setCashModal(true)}><Plus size={15} /> Add financial account</button>
              </FinanceTabHeading>
              <div className="finance-cash-overview-grid">
                <article className="finance-cash-total-card">
                  <div className="finance-cash-total-heading">
                    <span>Combined cash position</span>
                    <Wallet size={19} />
                  </div>
                  <strong>{formatUGX(cashBalanceTotal)}</strong>
                  <span>Across {cashAccounts.length} {cashAccounts.length === 1 ? 'financial account' : 'financial accounts'}</span>
                </article>
                <div className="finance-account-list">
                  <div className="finance-account-list-heading">
                    <div>
                      <h3>Financial accounts</h3>
                      <p>Current balances across cash, bank and mobile money.</p>
                    </div>
                    <span>{cashAccounts.length} {cashAccounts.length === 1 ? 'account' : 'accounts'}</span>
                  </div>
                  <div className="finance-cash-account-grid">
                    {cashAccounts.length ? cashAccounts.map((account) => (
                      <article className="finance-cash-account-card" key={account.id}>
                        <div className="finance-cash-account-type">
                          <Wallet size={16} />
                          <span>{account.kind.replaceAll('_', ' ')}</span>
                        </div>
                        <strong>{account.name}</strong>
                        <span className="finance-cash-account-label">Current balance</span>
                        <b>{formatUGX(Number(account.current_balance_ugx))}</b>
                        {isSuperuser && (
                          <button
                            type="button"
                            className="finance-delete-row-button"
                            aria-label={`Delete ${account.name}`}
                            onClick={() => requestRecordDelete('cash-account', account.id, account.name)}
                          >
                            <Trash2 size={15} /> Delete
                          </button>
                        )}
                      </article>
                    )) : (
                      <div className="finance-cash-account-empty">
                        <EmptyState title="No financial accounts yet" description="Add a cash, bank or mobile-money account to see its current balance here." />
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <DataTable
                title="Account movements"
                description="Cash, bank and mobile-money transactions with their journal references."
                emptyTitle="No account movements yet"
                emptyDescription="Record a transaction and link it to an account to see movements here."
                emptyAction={(
                  <button type="button" className="button button-outline button-small" onClick={() => setTransactionModal(true)}>
                    <Plus size={14} /> Record transaction
                  </button>
                )}
                headers={['Reference', 'Date', 'Account', 'Type', 'Description', 'Amount', 'Journal']}
                rows={cashTransactions.map((row) => [row.reference, row.transaction_date, row.account, row.transaction_type, row.description, formatUGX(Number(row.net_ugx)), row.journal_reference])}
                recordIds={isSuperuser ? cashTransactions.map((row) => Number(row.id)) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = cashTransactions.find((item) => Number(item.id) === id)
                    requestRecordDelete('cash-transaction', id, String(row?.reference || 'cash transaction'))
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'receivables-payables' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="WORKING CAPITAL"
                title="Receivables and payables"
                description="Monitor outstanding customer balances and supplier obligations."
              />
              <div className="finance-balance-summary-grid">
                <article className="finance-balance-summary-card is-receivable">
                  <span>Accounts receivable</span>
                  <strong>{formatUGX(Number(report?.cards?.accounts_receivable || 0))}</strong>
                  <small>Outstanding customer balances</small>
                </article>
                <article className="finance-balance-summary-card is-payable">
                  <span>Accounts payable</span>
                  <strong>{formatUGX(Number(report?.cards?.accounts_payable || 0))}</strong>
                  <small>Outstanding supplier obligations</small>
                </article>
              </div>
              <DataTable
                title="Open balances"
                description="Individual customer and supplier balances included in this report."
                headers={Object.keys(reportRows[0] ?? { reference: '', customer_or_supplier: '', balance: '' })}
                rows={reportRows.map((row) => Object.values(row))}
              />
            </section>
          )}

          {tab === 'assets-liabilities' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                className="finance-assets-heading"
                eyebrow="BALANCE SHEET"
                title="Assets and liabilities"
                description="Review fixed assets, depreciation and outstanding obligations."
              >
                <button type="button" className="button button-outline" onClick={() => setAssetModal(true)}>Add asset</button>
                <button type="button" className="button button-primary" onClick={() => setLiabilityModal(true)}>Add liability</button>
              </FinanceTabHeading>
              <DataTable
                title="Fixed assets"
                description="Acquisition cost, accumulated depreciation and current book value."
                headers={['Asset', 'Number', 'Cost', 'Accumulated depreciation', 'Book value']}
                rows={assets.map((row) => [row.name, row.asset_number, formatUGX(Number(row.acquisition_value_ugx)), formatUGX(Number(row.accumulated_depreciation_ugx)), formatUGX(Number(row.book_value_ugx))])}
                recordIds={isSuperuser ? assets.map((row) => row.id) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = assets.find((item) => item.id === id)
                    requestRecordDelete('asset', id, row?.name || 'fixed asset')
                  }
                  : undefined}
              />
              <DataTable
                title="Liabilities"
                description="Principal, outstanding balances and due dates."
                headers={['Reference', 'Type', 'Name', 'Principal', 'Outstanding', 'Due']}
                rows={liabilities.map((row) => [row.reference, row.kind, row.name, formatUGX(Number(row.principal_ugx)), formatUGX(Number(row.outstanding_ugx)), row.due_date || '—'])}
                recordIds={isSuperuser ? liabilities.map((row) => row.id) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = liabilities.find((item) => item.id === id)
                    requestRecordDelete('liability', id, row?.name || row?.reference || 'liability')
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'accounting' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="LEDGER & SETUP"
                title="Accounting records"
                description="Browse the chart of accounts, journal activity and accounting periods."
              >
                <form className="finance-search" onSubmit={(event) => event.preventDefault()}>
                  <Search size={15} />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search journals" />
                </form>
                <button type="button" className="button button-primary" onClick={() => setAccountModal(true)}>Add account</button>
              </FinanceTabHeading>
              <DataTable
                title="Chart of accounts"
                description="Accounts available for posting financial transactions."
                headers={['Code', 'Account', 'Type', 'Status']}
                rows={accounts.map((row) => [row.code, row.name, row.account_type, row.is_active ? 'Active' : 'Inactive'])}
                recordIds={isSuperuser ? accounts.map((row) => row.id) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = accounts.find((item) => item.id === id)
                    requestRecordDelete('account', id, row?.name || 'chart account')
                  }
                  : undefined}
              />
              <DataTable
                title="General journal"
                description="Journal entries matching the selected period and search."
                headers={['Reference', 'Date', 'Memo', 'Source', 'Debit', 'Credit', 'Balance']}
                rows={journal.map((row) => [row.reference, row.entry_date, row.memo, row.source_type, formatUGX(Number(row.debit_ugx)), formatUGX(Number(row.credit_ugx)), row.balanced ? 'Balanced' : 'Unbalanced'])}
                recordIds={isSuperuser ? journal.map((row) => row.id) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = journal.find((item) => item.id === id)
                    requestRecordDelete('journal', id, row?.reference || 'journal entry')
                  }
                  : undefined}
              />
              <DataTable
                title="Accounting periods"
                description="Financial periods configured for the accounting records."
                headers={['Period', 'Start', 'End', 'Status']}
                rows={periods.map((row) => [row.name, row.start_date, row.end_date, row.status])}
                recordIds={isSuperuser ? periods.map((row) => Number(row.id)) : undefined}
                onDeleteRecord={isSuperuser
                  ? (id) => {
                    const row = periods.find((item) => Number(item.id) === id)
                    requestRecordDelete('period', id, String(row?.name || 'accounting period'))
                  }
                  : undefined}
              />
            </section>
          )}

          {tab === 'reports' && (
            <section className="finance-tab-content">
              <FinanceTabHeading
                eyebrow="REPORTING"
                title="Financial reports"
                description="Generate core statements from the accounting records."
              >
                <select className="finance-report-select" value={reportType} onChange={(event) => setReportType(event.target.value)}>
                  <option value="trial_balance">Trial balance</option>
                  <option value="profit_loss">Profit & loss</option>
                  <option value="balance_sheet">Balance sheet</option>
                  <option value="cash_flow">Cash flow</option>
                  <option value="general_ledger">General ledger</option>
                  <option value="accounts_receivable">Accounts receivable</option>
                  <option value="accounts_payable">Accounts payable</option>
                </select>
                <button type="button" className="button button-outline" onClick={() => saveCsv(`finance-${reportType}.csv`, reportRows.length ? Object.keys(reportRows[0]) : ['report'], reportRows)}>
                  <Download size={15} /> Export CSV
                </button>
              </FinanceTabHeading>
              {report && (
                <>
                  {(report.revenue != null || report.expenses != null || report.net_profit != null) && (
                    <div className="finance-balance-summary-grid finance-report-summary-grid">
                      {report.revenue != null && <article className="finance-balance-summary-card is-receivable"><span>Revenue</span><strong>{formatUGX(Number(report.revenue))}</strong><small>For this report</small></article>}
                      {report.expenses != null && <article className="finance-balance-summary-card is-payable"><span>Expenses</span><strong>{formatUGX(Number(report.expenses))}</strong><small>For this report</small></article>}
                      {report.net_profit != null && <article className="finance-balance-summary-card is-profit"><span>Net profit</span><strong>{formatUGX(Number(report.net_profit))}</strong><small>For this report</small></article>}
                    </div>
                  )}
                  <DataTable
                    title="Report details"
                    description="Detailed records included in the selected financial report."
                    headers={Object.keys(reportRows[0] ?? { reference: '', description: '', debit: '', credit: '' })}
                    rows={reportRows.map((row) => Object.keys(row).map((key) => key.includes('ugx') || key === 'debit' || key === 'credit' || key === 'amount' || key === 'balance' ? formatUGX(Number(row[key])) : row[key]))}
                  />
                </>
              )}
            </section>
          )}
        </>
      )}

      {accountModal && <CreateAccountModal token={token} onClose={() => setAccountModal(false)} onSaved={() => { setAccountModal(false); setRefreshKey((value) => value + 1); notify('Finance account created.') }} />}
      {transactionModal && <CreateTransactionModal token={token} accounts={accounts} cashAccounts={cashAccounts} departments={departments} onClose={() => setTransactionModal(false)} onSaved={() => { setTransactionModal(false); setRefreshKey((value) => value + 1); notify('Financial transaction posted.') }} />}
      {cashModal && <CreateCashAccountModal token={token} accounts={accounts} onClose={() => setCashModal(false)} onSaved={() => { setCashModal(false); setRefreshKey((value) => value + 1); notify('Cash or bank account created.') }} />}
      {assetModal && <CreateAssetModal token={token} accounts={accounts} onClose={() => setAssetModal(false)} onSaved={() => { setAssetModal(false); setRefreshKey((value) => value + 1); notify('Fixed asset recorded.') }} />}
      {liabilityModal && <CreateLiabilityModal token={token} accounts={accounts} onClose={() => setLiabilityModal(false)} onSaved={() => { setLiabilityModal(false); setRefreshKey((value) => value + 1); notify('Liability recorded.') }} />}
      {payrollModal && <CreatePayrollModal token={token} employees={employees.filter((employee) => employee.is_active)} accounts={accounts} onClose={() => setPayrollModal(false)} onSaved={() => { setPayrollModal(false); setRefreshKey((value) => value + 1); notify('Payroll approved and posted.') }} />}
      {farmModal && <CreateFarmModal token={token} accounts={accounts} onClose={() => setFarmModal(false)} onSaved={() => { setFarmModal(false); setRefreshKey((value) => value + 1); notify('Farm record saved.') }} />}
      {deleteTarget && (
        <Modal
          className="finance-delete-modal"
          title={`Delete ${deleteTarget.label}?`}
          subtitle="This permanent action cannot be undone."
          onClose={() => setDeleteTarget(null)}
        >
          <form
            className="editor-form"
            onSubmit={(event) => {
              event.preventDefault()
              void confirmRecordDelete()
            }}
          >
            <p className="finance-delete-warning">
              Linked accounting, payroll, cash, purchasing and stock records may also be removed.
              Login accounts and customer orders are not deleted.
            </p>
            <FormField label="Type DELETE to confirm">
              <input
                autoComplete="off"
                autoFocus
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
              />
            </FormField>
            {deleteError && <ErrorState message={deleteError} />}
            <div className="finance-modal-actions">
              <button
                type="button"
                className="button button-outline"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button button-danger"
                disabled={deleteConfirmation !== 'DELETE' || deleting}
              >
                <Trash2 size={15} /> {deleting ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

function FinanceTabHeading({
  className = '',
  eyebrow,
  title,
  description,
  children,
}: {
  className?: string
  eyebrow: string
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className={`finance-tab-heading${className ? ` ${className}` : ''}`}>
      <div className="finance-tab-heading-copy">
        <span>{eyebrow}</span>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {children && <div className="finance-tab-heading-actions">{children}</div>}
    </div>
  )
}

function financeColumnLabel(header: string) {
  return header
    .replaceAll('_', ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    .replace(/\bUgx\b/g, 'UGX')
    .replace(/\bId\b/g, 'ID')
}

function DataTable({
  title,
  description,
  emptyTitle = 'No records found',
  emptyDescription = 'Records will appear here when they are available.',
  emptyAction,
  headers,
  rows,
  recordIds,
  onDeleteRecord,
}: {
  title: string
  description: string
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  headers: string[]
  rows: Array<Array<unknown>>
  recordIds?: number[]
  onDeleteRecord?: (id: number) => void
}) {
  const canDelete = Boolean(recordIds && onDeleteRecord)
  return (
    <div className="finance-data-panel">
      <div className="finance-data-panel-heading">
        <div>
          <h4>{title}</h4>
          <p>{description}</p>
        </div>
        <span className="finance-record-count">{rows.length} {rows.length === 1 ? 'record' : 'records'}</span>
      </div>
      <div className="table-wrap finance-table-wrap">
        {rows.length ? (
          <table className="data-table finance-table">
            <thead><tr>
              {headers.map((header) => <th key={header}>{financeColumnLabel(header)}</th>)}
              {canDelete && <th>Actions</th>}
            </tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={recordIds?.[index] ?? index}>
                  {row.map((cell, cellIndex) => <td key={cellIndex}>{String(cell ?? '—')}</td>)}
                  {canDelete && recordIds?.[index] != null && onDeleteRecord && (
                    <td>
                      <button
                        type="button"
                        className="finance-delete-row-button"
                        aria-label={`Delete record ${recordIds[index]}`}
                        onClick={() => onDeleteRecord(recordIds[index])}
                      >
                        <Trash2 size={15} /> Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="finance-table-empty">
            <span className="finance-table-empty-mark">—</span>
            <strong>{emptyTitle}</strong>
            <span>{emptyDescription}</span>
            {emptyAction && <div className="finance-table-empty-action">{emptyAction}</div>}
          </div>
        )}
      </div>
    </div>
  )
}

function CreateAccountModal({
  token,
  onClose,
  onSaved,
}: {
  token: string
  onClose: () => void
  onSaved: () => void
}) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState<FinanceAccountRow['account_type']>('expense')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinanceAccount(token, { code, name, account_type: type })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create account.')
    }
  }
  return (
    <Modal title="Create chart of accounts entry" subtitle="The account becomes available for journals and transaction posting." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Account code"><input required value={code} onChange={(event) => setCode(event.target.value)} /></FormField>
          <FormField label="Account name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Account type"><select value={type} onChange={(event) => setType(event.target.value as FinanceAccountRow['account_type'])}><option value="asset">Asset</option><option value="liability">Liability</option><option value="equity">Equity</option><option value="income">Income / revenue</option><option value="expense">Expense</option></select></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Create account</button></div>
      </form>
    </Modal>
  )
}

function CreateTransactionModal({
  token,
  accounts,
  cashAccounts,
  departments,
  onClose,
  onSaved,
}: {
  token: string
  accounts: FinanceAccountRow[]
  cashAccounts: FinanceCashAccount[]
  departments: Array<{ id: number; name: string; code: string; is_active: boolean }>
  onClose: () => void
  onSaved: () => void
}) {
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [debit, setDebit] = useState<number | ''>('')
  const [credit, setCredit] = useState<number | ''>('')
  const [department, setDepartment] = useState<number | ''>('')
  const [cashAccount, setCashAccount] = useState<number | ''>('')
  const [party, setParty] = useState('')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinanceTransaction(token, {
        idempotency_key: crypto.randomUUID(),
        transaction_date: date,
        description,
        category,
        amount_ugx: amount,
        payment_method: 'cash',
        debit_account_id: debit,
        credit_account_id: credit,
        department_id: department || null,
        cash_account_id: cashAccount || null,
        related_party: party,
      })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not record transaction.')
    }
  }
  return (
    <Modal title="Record financial transaction" subtitle="A balanced journal entry is created automatically." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Description"><input required value={description} onChange={(event) => setDescription(event.target.value)} /></FormField>
          <FormField label="Category"><input required value={category} onChange={(event) => setCategory(event.target.value)} /></FormField>
          <FormField label="Amount (UGX)"><input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></FormField>
          <FormField label="Date"><input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></FormField>
          <FormField label="Debit account"><select required value={debit} onChange={(event) => setDebit(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((account) => account.is_active).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></FormField>
          <FormField label="Credit account"><select required value={credit} onChange={(event) => setCredit(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((account) => account.is_active).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></FormField>
          <FormField label="Department"><select value={department} onChange={(event) => setDepartment(event.target.value ? Number(event.target.value) : '')}><option value="">No department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></FormField>
          <FormField label="Cash, bank or mobile money"><select value={cashAccount} onChange={(event) => setCashAccount(event.target.value ? Number(event.target.value) : '')}><option value="">Not applicable</option>{cashAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></FormField>
          <FormField label="Customer, supplier or payee"><input value={party} onChange={(event) => setParty(event.target.value)} /></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Post transaction</button></div>
      </form>
    </Modal>
  )
}

function CreateCashAccountModal({
  token,
  accounts,
  onClose,
  onSaved,
}: {
  token: string
  accounts: FinanceAccountRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('cash')
  const [financeAccount, setFinanceAccount] = useState<number | ''>('')
  const [opening, setOpening] = useState('0')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinanceCashAccount(token, { name, kind, finance_account_id: financeAccount, opening_balance_ugx: opening })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create financial account.')
    }
  }
  return (
    <Modal title="Create cash, bank or mobile money account" subtitle="Configure the account and opening balance." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Account name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Account type"><select value={kind} onChange={(event) => setKind(event.target.value)}><option value="cash">Cash</option><option value="bank">Bank</option><option value="mobile_money">Mobile money</option><option value="other">Other</option></select></FormField>
          <FormField label="Chart of accounts account"><select required value={financeAccount} onChange={(event) => setFinanceAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></FormField>
          <FormField label="Opening balance (UGX)"><input type="number" step="0.01" value={opening} onChange={(event) => setOpening(event.target.value)} /></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Create account</button></div>
      </form>
    </Modal>
  )
}

function CreateAssetModal({
  token,
  accounts,
  onClose,
  onSaved,
}: {
  token: string
  accounts: FinanceAccountRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [assetNumber, setAssetNumber] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10))
  const [cost, setCost] = useState('')
  const [life, setLife] = useState('60')
  const [assetAccount, setAssetAccount] = useState<number | ''>('')
  const [accumulated, setAccumulated] = useState<number | ''>('')
  const [expense, setExpense] = useState<number | ''>('')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinanceAsset(token, { name, asset_number: assetNumber, purchase_date: purchaseDate, purchase_cost_ugx: cost, useful_life_months: life, asset_account_id: assetAccount, accumulated_depreciation_account_id: accumulated, depreciation_expense_account_id: expense })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create asset.')
    }
  }
  return (
    <Modal title="Register fixed asset" subtitle="The purchase and asset value are posted to accounting." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Asset name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Asset identification number"><input required value={assetNumber} onChange={(event) => setAssetNumber(event.target.value)} /></FormField>
          <FormField label="Purchase date"><input required type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></FormField>
          <FormField label="Purchase cost (UGX)"><input required type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} /></FormField>
          <FormField label="Useful life (months)"><input required type="number" min="1" value={life} onChange={(event) => setLife(event.target.value)} /></FormField>
          <FormField label="Asset account"><select required value={assetAccount} onChange={(event) => setAssetAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Accumulated depreciation account"><select required value={accumulated} onChange={(event) => setAccumulated(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Depreciation expense account"><select required value={expense} onChange={(event) => setExpense(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'expense').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Register asset</button></div>
      </form>
    </Modal>
  )
}

function CreateLiabilityModal({
  token,
  accounts,
  onClose,
  onSaved,
}: {
  token: string
  accounts: FinanceAccountRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('bank_loan')
  const [principal, setPrincipal] = useState('')
  const [account, setAccount] = useState<number | ''>('')
  const [dueDate, setDueDate] = useState('')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinanceLiability(token, { name, kind, principal_ugx: principal, liability_account_id: account, due_date: dueDate || null })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create liability.')
    }
  }
  return (
    <Modal title="Record liability" subtitle="Supplier debts, loans and other obligations." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Liability name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Type"><select value={kind} onChange={(event) => setKind(event.target.value)}><option value="bank_loan">Bank loan</option><option value="owner_loan">Owner loan</option><option value="supplier_debt">Supplier debt</option><option value="salary_payable">Salary payable</option><option value="tax_payable">Tax payable</option><option value="other">Other liability</option></select></FormField>
          <FormField label="Principal (UGX)"><input required type="number" min="0" step="0.01" value={principal} onChange={(event) => setPrincipal(event.target.value)} /></FormField>
          <FormField label="Liability account"><select required value={account} onChange={(event) => setAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'liability').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Due date"><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Save liability</button></div>
      </form>
    </Modal>
  )
}

function CreatePayrollModal({
  token,
  employees,
  accounts,
  onClose,
  onSaved,
}: {
  token: string
  employees: FinanceEmployee[]
  accounts: FinanceAccountRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [salaryExpense, setSalaryExpense] = useState<number | ''>('')
  const [salaryLiability, setSalaryLiability] = useState<number | ''>('')
  const [selected, setSelected] = useState<number[]>([])
  const [preview, setPreview] = useState<FinancePayrollPreview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [approving, setApproving] = useState(false)
  const [error, setError] = useState('')
  const calculate = async () => {
    if (!start || !end || !selected.length) {
      setError('Choose the payroll month and at least one employee.')
      return
    }
    setPreviewing(true)
    setError('')
    try {
      setPreview(await api.previewFinancePayroll(token, {
        start_date: start,
        end_date: end,
        employee_ids: selected,
      }))
    } catch (requestError) {
      setPreview(null)
      setError(requestError instanceof Error ? requestError.message : 'Could not calculate payroll.')
    } finally {
      setPreviewing(false)
    }
  }
  const approve = async () => {
    if (!preview || !salaryExpense || !salaryLiability) {
      setError('Preview payroll and choose both posting accounts before approval.')
      return
    }
    setApproving(true)
    setError('')
    try {
      await api.createFinancePayroll(token, {
        name,
        start_date: start,
        end_date: end,
        salary_expense_account_id: salaryExpense,
        salary_liability_account_id: salaryLiability,
        employee_ids: selected,
        preview_hash: preview.preview_hash,
      })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not process payroll.')
    } finally {
      setApproving(false)
    }
  }
  const toggleEmployee = (employeeId: number, checked: boolean) => {
    setSelected((values) => checked
      ? [...values, employeeId]
      : values.filter((value) => value !== employeeId))
    setPreview(null)
  }
  return (
    <Modal
      className="finance-payroll-modal"
      title="Process payroll period"
      subtitle="Preview attendance-based pay first. Approval saves a calculation snapshot and posts salary expense and obligations."
      onClose={onClose}
    >
      <form className="editor-form finance-payroll-form" onSubmit={(event) => event.preventDefault()}>
        <FormField className="finance-payroll-name" label="Payroll name">
          <input required value={name} onChange={(event) => setName(event.target.value)} />
        </FormField>
        <div className="form-grid finance-payroll-fields">
          <FormField label="Month start"><input required type="date" value={start} onChange={(event) => { setStart(event.target.value); setPreview(null) }} /></FormField>
          <FormField label="Month end"><input required type="date" value={end} onChange={(event) => { setEnd(event.target.value); setPreview(null) }} /></FormField>
          <FormField label="Salary expense account"><select required value={salaryExpense} onChange={(event) => setSalaryExpense(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'expense').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Salary liability account"><select required value={salaryLiability} onChange={(event) => setSalaryLiability(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'liability').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
        </div>
        <fieldset className="finance-payroll-employees">
          <legend>Employees</legend>
          <div className="finance-payroll-employee-heading">
            <span>Choose employees to include</span>
            <strong>{selected.length} selected</strong>
          </div>
          <div className="finance-checkbox-list">
            {employees.map((employee) => (
              <label
                className={`finance-employee-option${selected.includes(employee.id) ? ' is-selected' : ''}`}
                key={employee.id}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(employee.id)}
                  onChange={(event) => toggleEmployee(employee.id, event.target.checked)}
                />
                <span className="finance-employee-name">{employee.name}</span>
                <strong className="finance-employee-salary">{employee.pay_basis === 'daily' ? `${formatUGX(Number(employee.daily_rate_ugx))} / day` : `${formatUGX(Number(employee.basic_salary_ugx))} / month`}</strong>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="finance-payroll-preview-actions">
          <button type="button" className="button button-outline" onClick={() => void calculate()} disabled={previewing || !selected.length}>
            {previewing ? 'Calculating…' : 'Calculate payroll preview'}
          </button>
        </div>
        {preview && (
          <section className="finance-payroll-preview">
            <div className="finance-payroll-preview-totals">
              <article><span>Gross pay</span><strong>{formatUGX(Number(preview.gross_ugx))}</strong></article>
              <article><span>Net pay</span><strong>{formatUGX(Number(preview.net_ugx))}</strong></article>
            </div>
            <p>Overtime is paid at 1× the normal hourly rate. The standard day is 8 hours. PAYE and NSSF are not automatically calculated.</p>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Employee</th><th>Days worked / scheduled</th><th>Missed</th><th>Short hours</th><th>Overtime</th><th>Base pay</th><th>Overtime pay</th><th>Task deductions</th><th>Total deductions</th><th>Net pay</th></tr></thead>
                <tbody>{preview.lines.map((line: FinancePayrollCalculation) => (
                  <tr key={line.employee_id}>
                    <td><strong>{line.employee_name}</strong><small>{line.employee_number} · {line.pay_basis}</small></td>
                    <td>{line.days_worked} / {line.scheduled_days}</td>
                    <td>{line.missed_days}</td>
                    <td>{line.short_hours}</td>
                    <td>{line.overtime_hours} h</td>
                    <td>{formatUGX(Number(line.basic_salary_ugx))}</td>
                    <td>{formatUGX(Number(line.overtime_ugx))}</td>
                    <td>
                      {formatUGX(Number(line.task_deduction_ugx ?? 0))}
                      {line.task_deductions?.length ? (
                        <small>{line.task_deductions.map((task) => task.title).join(', ')}</small>
                      ) : null}
                    </td>
                    <td>{formatUGX(Number(line.deductions_ugx))}</td>
                    <td><strong>{formatUGX(Number(line.net_salary_ugx))}</strong></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        )}
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions">
          <button type="button" className="button button-outline" onClick={onClose}>Cancel</button>
          <button type="button" className="button button-primary" onClick={() => void approve()} disabled={!preview || approving || !salaryExpense || !salaryLiability}>
            {approving ? 'Approving…' : 'Approve & post payroll'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function CreateFarmModal({
  token,
  accounts,
  onClose,
  onSaved,
}: {
  token: string
  accounts: FinanceAccountRow[]
  onClose: () => void
  onSaved: () => void
}) {
  const [kind, setKind] = useState<'livestock' | 'production'>('livestock')
  const [name, setName] = useState('')
  const [tag, setTag] = useState('')
  const [animalType, setAnimalType] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [assetAccount, setAssetAccount] = useState<number | ''>('')
  const [productName, setProductName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('')
  const [cost, setCost] = useState('')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.saveFinanceFarmRecord(token, kind === 'livestock'
        ? { kind, animal_or_group_name: name, tag_number: tag, animal_type: animalType, purchase_price_ugx: purchasePrice, asset_account_id: assetAccount }
        : { kind, product_name: productName, quantity, unit, production_cost_ugx: cost })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save farm record.')
    }
  }
  return (
    <Modal title="Add farm financial record" subtitle="Livestock purchases and production transfer values into accounting." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <FormField label="Record type"><select value={kind} onChange={(event) => setKind(event.target.value as 'livestock' | 'production')}><option value="livestock">Livestock purchase</option><option value="production">Farm production</option></select></FormField>
        {kind === 'livestock' ? (
          <div className="form-grid">
            <FormField label="Animal or group name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
            <FormField label="Tag number"><input required value={tag} onChange={(event) => setTag(event.target.value)} /></FormField>
            <FormField label="Animal type"><input required value={animalType} onChange={(event) => setAnimalType(event.target.value)} /></FormField>
            <FormField label="Purchase price (UGX)"><input required type="number" min="0" step="0.01" value={purchasePrice} onChange={(event) => setPurchasePrice(event.target.value)} /></FormField>
            <FormField label="Livestock asset account"><select required value={assetAccount} onChange={(event) => setAssetAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.is_active && row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          </div>
        ) : (
          <div className="form-grid">
            <FormField label="Product name"><input required value={productName} onChange={(event) => setProductName(event.target.value)} /></FormField>
            <FormField label="Quantity"><input required type="number" min="0.001" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></FormField>
            <FormField label="Unit"><input required value={unit} onChange={(event) => setUnit(event.target.value)} /></FormField>
            <FormField label="Production cost (UGX)"><input type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} /></FormField>
          </div>
        )}
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Save record</button></div>
      </form>
    </Modal>
  )
}
