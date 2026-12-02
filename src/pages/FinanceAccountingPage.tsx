import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, Plus, RefreshCcw, Search } from 'lucide-react'
import { api } from '../api'
import type {
  FinanceAccountRow,
  FinanceAsset,
  FinanceCashAccount,
  FinanceEmployee,
  FinanceJournalEntry,
  FinanceLiability,
  FinanceOverviewData,
  FinancePayroll,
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
}: {
  token: string
  notify: (message: string) => void
}) {
  const [tab, setTab] = useState<FinanceTab>('overview')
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

  const [accountModal, setAccountModal] = useState(false)
  const [transactionModal, setTransactionModal] = useState(false)
  const [cashModal, setCashModal] = useState(false)
  const [assetModal, setAssetModal] = useState(false)
  const [liabilityModal, setLiabilityModal] = useState(false)
  const [employeeModal, setEmployeeModal] = useState(false)
  const [payrollModal, setPayrollModal] = useState(false)
  const [farmModal, setFarmModal] = useState(false)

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
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load finance records.')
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
    <div className="finance-toolbar">
      <label><span>From</span><input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
      <label><span>To</span><input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
      <button type="button" className="button button-outline button-small" onClick={() => setRefreshKey((value) => value + 1)}>
        <RefreshCcw size={14} /> Refresh
      </button>
    </div>
  ), [start, end])

  const reportRows = report?.rows ?? []

  return (
    <div className="finance-page">
      <div className="finance-heading">
        <div>
          <span className="eyebrow">Finance & Accounting</span>
          <h2>Financial management</h2>
          <p>Actual accounting, cash, payroll, assets, farm and reporting records.</p>
        </div>
      </div>
      <div className="finance-tabs" role="tablist">
        {tabs.map((item) => (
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
      {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
      {loading ? <LoadingState label="Loading financial records…" /> : (
        <>
          {tab === 'overview' && overview && (
            <section>
              <div className="finance-card-grid">
                {[
                  ['total_revenue', 'Total revenue'],
                  ['total_operating_expenses', 'Operating expenses'],
                  ['net_profit', 'Net profit'],
                  ['gross_profit', 'Gross profit'],
                  ['cash_on_hand', 'Cash on hand'],
                  ['accounts_receivable', 'Accounts receivable'],
                  ['accounts_payable', 'Accounts payable'],
                  ['total_assets', 'Total assets'],
                  ['total_liabilities', 'Total liabilities'],
                  ['employee_salary_obligations', 'Salary obligations'],
                  ['inventory_value', 'Inventory value'],
                  ['outstanding_loans', 'Outstanding loans'],
                ].map(([key, label]) => (
                  <article className="finance-card" key={key}>
                    <span>{label}</span>
                    <strong>{formatUGX(Number(overview.cards[key] || 0))}</strong>
                  </article>
                ))}
              </div>
              <div className="finance-chart-panel">
                <h3>Monthly income, expenses and profit</h3>
                {overview.chart.length ? (
                  <div className="finance-chart-list">
                    {overview.chart.map((row) => (
                      <div key={row.month} className="finance-chart-row">
                        <strong>{row.month}</strong>
                        <span>Income {formatUGX(Number(row.income))}</span>
                        <span>Expenses {formatUGX(Number(row.expenses))}</span>
                        <span>Profit {formatUGX(Number(row.profit))}</span>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState title="No accounting activity" description="Posted journal entries will appear in the overview." />}
              </div>
            </section>
          )}

          {tab === 'transactions' && (
            <section>
              <div className="finance-section-heading">
                <h3>Central financial transaction register</h3>
                <button type="button" className="button button-primary" onClick={() => setTransactionModal(true)}><Plus size={15} /> Record transaction</button>
              </div>
              <DataTable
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
              />
            </section>
          )}

          {tab === 'income-expenses' && (
            <section>
              <div className="finance-section-heading">
                <h3>Income and expense categories</h3>
              </div>
              <DataTable
                headers={['Reference', 'Date', 'Description', 'Category', 'Amount', 'Status']}
                rows={transactions.map((row) => [
                  row.reference,
                  row.transaction_date,
                  row.description,
                  row.category,
                  formatUGX(Number(row.amount_ugx)),
                  row.status,
                ])}
              />
            </section>
          )}

          {tab === 'payroll' && (
            <section>
              <div className="finance-section-heading">
                <h3>Employees & payroll</h3>
                <div>
                  <button type="button" className="button button-outline" onClick={() => setEmployeeModal(true)}>Add employee</button>
                  <button type="button" className="button button-primary" onClick={() => setPayrollModal(true)}>Process payroll</button>
                </div>
              </div>
              <h4>Employees</h4>
              <DataTable
                headers={['Employee', 'Number', 'Department', 'Basic salary', 'Status']}
                rows={employees.map((row) => [row.name, row.employee_number, row.department, formatUGX(Number(row.basic_salary_ugx)), row.is_active ? 'Active' : 'Inactive'])}
              />
              <h4>Payroll periods</h4>
              <DataTable
                headers={['Period', 'Dates', 'Employees', 'Gross', 'Net', 'Status', 'Journal']}
                rows={payroll.map((row) => [row.name, `${row.start_date} – ${row.end_date}`, row.employees, formatUGX(Number(row.gross_ugx)), formatUGX(Number(row.net_ugx)), row.status, row.journal_reference])}
              />
            </section>
          )}

          {tab === 'farm' && (
            <section>
              <div className="finance-section-heading">
                <h3>Farm & livestock accounting</h3>
                <button type="button" className="button button-primary" onClick={() => setFarmModal(true)}><Plus size={15} /> Add farm record</button>
              </div>
              <h4>Livestock assets</h4>
              <DataTable
                headers={Object.keys(farm.livestock[0] ?? { animal_or_group_name: '', tag_number: '', animal_type: '', purchase_price_ugx: '', carrying_value_ugx: '', status: '' })}
                rows={farm.livestock.map((row) => Object.keys(row).map((key) => key.endsWith('_ugx') ? formatUGX(Number(row[key])) : row[key]))}
              />
              <h4>Production records</h4>
              <DataTable
                headers={Object.keys(farm.production[0] ?? { production_date: '', product_name: '', quantity: '', unit: '', production_cost_ugx: '' })}
                rows={farm.production.map((row) => Object.keys(row).map((key) => key.endsWith('_ugx') ? formatUGX(Number(row[key])) : row[key]))}
              />
            </section>
          )}

          {tab === 'cash' && (
            <section>
              <div className="finance-section-heading">
                <h3>Cash, bank & mobile money</h3>
                <button type="button" className="button button-primary" onClick={() => setCashModal(true)}><Plus size={15} /> Add financial account</button>
              </div>
              <div className="finance-card-grid compact">
                {cashAccounts.map((account) => (
                  <article className="finance-card" key={account.id}>
                    <span>{account.kind.replaceAll('_', ' ')}</span>
                    <strong>{account.name}</strong>
                    <small>{formatUGX(Number(account.current_balance_ugx))}</small>
                  </article>
                ))}
              </div>
              <DataTable
                headers={['Reference', 'Date', 'Account', 'Type', 'Description', 'Amount', 'Journal']}
                rows={cashTransactions.map((row) => [row.reference, row.transaction_date, row.account, row.transaction_type, row.description, formatUGX(Number(row.net_ugx)), row.journal_reference])}
              />
            </section>
          )}

          {tab === 'receivables-payables' && (
            <section>
              <div className="finance-section-heading">
                <h3>Receivables & payables</h3>
              </div>
              <div className="finance-card-grid compact">
                <article className="finance-card"><span>Accounts receivable</span><strong>{formatUGX(Number(report?.cards?.accounts_receivable || 0))}</strong></article>
                <article className="finance-card"><span>Accounts payable</span><strong>{formatUGX(Number(report?.cards?.accounts_payable || 0))}</strong></article>
              </div>
              <DataTable headers={Object.keys(reportRows[0] ?? { reference: '', customer_or_supplier: '', balance: '' })} rows={reportRows.map((row) => Object.values(row))} />
            </section>
          )}

          {tab === 'assets-liabilities' && (
            <section>
              <div className="finance-section-heading">
                <h3>Assets & liabilities</h3>
                <div>
                  <button type="button" className="button button-outline" onClick={() => setAssetModal(true)}>Add asset</button>
                  <button type="button" className="button button-primary" onClick={() => setLiabilityModal(true)}>Add liability</button>
                </div>
              </div>
              <h4>Fixed assets</h4>
              <DataTable
                headers={['Asset', 'Number', 'Cost', 'Accumulated depreciation', 'Book value']}
                rows={assets.map((row) => [row.name, row.asset_number, formatUGX(Number(row.acquisition_value_ugx)), formatUGX(Number(row.accumulated_depreciation_ugx)), formatUGX(Number(row.book_value_ugx))])}
              />
              <h4>Liabilities</h4>
              <DataTable
                headers={['Reference', 'Type', 'Name', 'Principal', 'Outstanding', 'Due']}
                rows={liabilities.map((row) => [row.reference, row.kind, row.name, formatUGX(Number(row.principal_ugx)), formatUGX(Number(row.outstanding_ugx)), row.due_date || '—'])}
              />
            </section>
          )}

          {tab === 'accounting' && (
            <section>
              <div className="finance-section-heading">
                <h3>Accounting records</h3>
                <form className="finance-search" onSubmit={(event) => event.preventDefault()}>
                  <Search size={15} />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search journals" />
                </form>
                <button type="button" className="button button-primary" onClick={() => setAccountModal(true)}>Add account</button>
              </div>
              <h4>Chart of accounts</h4>
              <DataTable
                headers={['Code', 'Account', 'Type', 'Status']}
                rows={accounts.map((row) => [row.code, row.name, row.account_type, row.is_active ? 'Active' : 'Inactive'])}
              />
              <h4>General journal</h4>
              <DataTable
                headers={['Reference', 'Date', 'Memo', 'Source', 'Debit', 'Credit', 'Balance']}
                rows={journal.map((row) => [row.reference, row.entry_date, row.memo, row.source_type, formatUGX(Number(row.debit_ugx)), formatUGX(Number(row.credit_ugx)), row.balanced ? 'Balanced' : 'Unbalanced'])}
              />
              <h4>Accounting periods</h4>
              <DataTable
                headers={['Period', 'Start', 'End', 'Status']}
                rows={periods.map((row) => [row.name, row.start_date, row.end_date, row.status])}
              />
            </section>
          )}

          {tab === 'reports' && (
            <section>
              <div className="finance-section-heading">
                <h3>Financial reports</h3>
                <select value={reportType} onChange={(event) => setReportType(event.target.value)}>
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
              </div>
              {report && (
                <>
                  {(report.revenue || report.expenses || report.net_profit) && (
                    <div className="finance-card-grid compact">
                      {report.revenue && <article className="finance-card"><span>Revenue</span><strong>{formatUGX(Number(report.revenue))}</strong></article>}
                      {report.expenses && <article className="finance-card"><span>Expenses</span><strong>{formatUGX(Number(report.expenses))}</strong></article>}
                      {report.net_profit && <article className="finance-card"><span>Net profit</span><strong>{formatUGX(Number(report.net_profit))}</strong></article>}
                    </div>
                  )}
                  <DataTable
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
      {employeeModal && <CreateEmployeeModal token={token} onClose={() => setEmployeeModal(false)} onSaved={() => { setEmployeeModal(false); setRefreshKey((value) => value + 1); notify('Employee added.') }} />}
      {payrollModal && <CreatePayrollModal token={token} employees={employees} accounts={accounts} onClose={() => setPayrollModal(false)} onSaved={() => { setPayrollModal(false); setRefreshKey((value) => value + 1); notify('Payroll approved and posted.') }} />}
      {farmModal && <CreateFarmModal token={token} accounts={accounts} onClose={() => setFarmModal(false)} onSaved={() => { setFarmModal(false); setRefreshKey((value) => value + 1); notify('Farm record saved.') }} />}
    </div>
  )
}

function DataTable({ headers, rows }: { headers: string[]; rows: Array<Array<unknown>> }) {
  return (
    <div className="table-wrap finance-table-wrap">
      <table className="data-table finance-table">
        <thead><tr>{headers.map((header) => <th key={header}>{header.replaceAll('_', ' ')}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{String(cell ?? '—')}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="empty-inline">No financial records found.</p>}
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
          <FormField label="Debit account"><select required value={debit} onChange={(event) => setDebit(Number(event.target.value))}><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></FormField>
          <FormField label="Credit account"><select required value={credit} onChange={(event) => setCredit(Number(event.target.value))}><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></FormField>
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
          <FormField label="Chart of accounts account"><select required value={financeAccount} onChange={(event) => setFinanceAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></FormField>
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
          <FormField label="Asset account"><select required value={assetAccount} onChange={(event) => setAssetAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Accumulated depreciation account"><select required value={accumulated} onChange={(event) => setAccumulated(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Depreciation expense account"><select required value={expense} onChange={(event) => setExpense(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'expense').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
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
          <FormField label="Liability account"><select required value={account} onChange={(event) => setAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'liability').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Due date"><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Save liability</button></div>
      </form>
    </Modal>
  )
}

function CreateEmployeeModal({
  token,
  onClose,
  onSaved,
}: {
  token: string
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [salary, setSalary] = useState('')
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinanceEmployee(token, { name, employee_number: number, basic_salary_ugx: salary })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add employee.')
    }
  }
  return (
    <Modal title="Add employee" subtitle="Salary records remain linked to payroll periods." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Employee name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Employee number"><input required value={number} onChange={(event) => setNumber(event.target.value)} /></FormField>
          <FormField label="Basic salary (UGX)"><input required type="number" min="0" step="0.01" value={salary} onChange={(event) => setSalary(event.target.value)} /></FormField>
        </div>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Add employee</button></div>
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
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api.createFinancePayroll(token, {
        name,
        start_date: start,
        end_date: end,
        salary_expense_account_id: salaryExpense,
        salary_liability_account_id: salaryLiability,
        lines: selected.map((employeeId) => {
          const employee = employees.find((row) => row.id === employeeId)!
          return { employee_id: employeeId, basic_salary_ugx: employee.basic_salary_ugx }
        }),
      })
      onSaved()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not process payroll.')
    }
  }
  return (
    <Modal title="Process payroll period" subtitle="The approved payroll posts salary expense and salary obligations." onClose={onClose}>
      <form className="editor-form" onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <FormField label="Payroll name"><input required value={name} onChange={(event) => setName(event.target.value)} /></FormField>
          <FormField label="Start date"><input required type="date" value={start} onChange={(event) => setStart(event.target.value)} /></FormField>
          <FormField label="End date"><input required type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></FormField>
          <FormField label="Salary expense account"><select required value={salaryExpense} onChange={(event) => setSalaryExpense(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'expense').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
          <FormField label="Salary liability account"><select required value={salaryLiability} onChange={(event) => setSalaryLiability(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'liability').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
        </div>
        <FormField label="Employees">
          <div className="finance-checkbox-list">
            {employees.map((employee) => (
              <label key={employee.id}><input type="checkbox" checked={selected.includes(employee.id)} onChange={(event) => setSelected((values) => event.target.checked ? [...values, employee.id] : values.filter((value) => value !== employee.id))} /> {employee.name} · {formatUGX(Number(employee.basic_salary_ugx))}</label>
            ))}
          </div>
        </FormField>
        {error && <ErrorState message={error} />}
        <div className="finance-modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={!selected.length}>Approve & post payroll</button></div>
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
            <FormField label="Livestock asset account"><select required value={assetAccount} onChange={(event) => setAssetAccount(Number(event.target.value))}><option value="">Select account</option>{accounts.filter((row) => row.account_type === 'asset').map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></FormField>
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
