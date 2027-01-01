export type PurchasingTab =
  | 'overview'
  | 'purchase-orders'
  | 'goods-received'
  | 'supplier-invoices'
  | 'suppliers'
  | 'supplier-payments'

export interface InventoryReportColumn {
  key: string
  label: string
}

export interface InventoryReportRow {
  [key: string]: string | number | null
}

export interface InventoryReport {
  report: string
  title: string
  period: { start: string; end: string }
  columns: InventoryReportColumn[]
  summary: {
    rows: number
    quantity_in: number | string
    quantity_out: number | string
    quantity: number | string
    difference?: number | string
    value: number | string
    revenue: number | string
    cogs: number | string
    gross_profit: number | string
  }
  chart: Array<{ label: string; value: number | string }>
  rows: InventoryReportRow[]
  notes?: string
}

export interface InventoryReportFilters {
  report: string
  range: string
  start?: string
  end?: string
  category?: string
  product?: string
  location?: string
  q?: string
}

export interface InventoryMovementRow {
  reference: string
  created_at: string
  item_id: number
  item: string
  sku: string
  category: string
  movement_type: string
  movement_label: string
  quantity_in: string
  quantity_out: string
  previous_balance: string
  new_balance: string
  unit_cost: string
  total_value: string
  location_id: number
  location: string
  reason: string
  related_transaction: string
  source_type: string
  source_id: string
  created_by: string
  approved_by: string
  status: string
  department: string
  supplier: string
  batch_number: string
  expiry_date: string | null
}

export type InventoryMovementDetail = Omit<
  InventoryMovementRow,
  'related_transaction'
> & {
  product_image: string
  supporting_document: string
  related_transaction: {
    type: string
    reference: string
    url: string
    purchase_order?: string
    purchase_order_id?: number
    goods_receipt_id?: number
    source_location?: string
    destination_location?: string
  }
}

export interface InventoryRecipeIngredient {
  id?: number
  item_id: number
  item: string
  sku?: string
  category?: string
  quantity: string
  unit: string
  item_unit?: string
  quantity_per_serving?: string
  wastage_percent: string
  notes?: string
  unit_cost: string
  total_cost_ugx: string
  available_stock?: string
  minimum_stock?: string
  stock_status?: string
}

export interface InventoryRecipe {
  id: number
  product_id: number
  product: string
  product_image: string
  category_id: number
  category: string
  name: string
  code: string
  description: string
  selling_price: string
  instructions: string
  serving_size: string
  preparation_time_minutes: number
  other_cost_ugx: string
  wastage_percent: string
  ingredient_cost_ugx: string
  total_cost_ugx: string
  gross_profit_ugx: string
  gross_margin_percent: string
  availability: 'available' | 'limited' | 'insufficient'
  auto_unavailable_when_insufficient: boolean
  is_active: boolean
  updated_at: string
  created_at: string
  ingredients: InventoryRecipeIngredient[]
  versions?: Array<{
    version: number
    change_summary: string
    created_at: string
    created_by: string
    snapshot: Record<string, unknown>
  }>
}

export interface StaffEmployeeAssignment {
  id: number
  previous_department: string
  new_department: string
  previous_position: string
  new_position: string
  reason: string
  actor: string
  changed_at: string
}

export interface InventoryRecipeDashboard {
  total_recipes: number
  configured_recipes: number
  unconfigured_products: number
  total_ingredients: number
  low_stock_recipes: number
  updated_costs: number
  recently_updated: InventoryRecipe[]
  replenishment_items: Array<{
    id: number
    name: string
    sku: string
    category: string
    quantity: string
    unit: string
    minimum: string
    unit_cost: string
  }>
}

export interface InventoryRecipeIngredientRow {
  id: number
  name: string
  sku: string
  category: string
  image_url?: string
  quantity: string
  unit: string
  unit_cost: string
  stock_value: string
  minimum: string
  supplier: string
  status: 'in' | 'low' | 'out'
  total_consumed: string
  total_consumption_cost: string
  used_in: Array<{
    recipe_id: number
    recipe: string
    product: string
    quantity: string
    unit: string
    wastage_percent: string
  }>
}

export interface InventoryRecipeIngredientOption {
  id: number
  name: string
  sku: string
  category: string
  quantity: string
  unit: string
  status: 'in' | 'low' | 'out'
}

export interface InventoryRecipeReport {
  report: string
  start: string
  end: string
  columns: string[]
  rows: Array<Record<string, string | number>>
  summary: { rows: number }
}

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_approval'
  | 'rejected'
  | 'approved'
  | 'ordered'
  | 'partially_received'
  | 'fully_received'
  | 'cancelled'

export interface SupplierCategory {
  id: number
  name: string
}

export interface Supplier {
  id: number
  name: string
  contact_person: string
  phone: string
  email: string
  address: string
  tin: string
  category: number | null
  category_name: string
  products: number[]
  payment_terms: string
  payment_details: string
  notes: string
  is_active: boolean
  outstanding_balance_ugx: string
  created_at: string
}

export interface PurchasingItem {
  id: number
  name: string
  sku: string | null
  category: string
  description?: string
  item_type: 'stock' | 'service'
  unit_of_measure: string
  image_url?: string
  linked_menu_product: number | null
  linked_menu_product_name: string
  expense_account: number | null
  expense_account_name: string
  quantity_on_hand: string
  average_unit_cost_ugx: string
  reorder_level: string
  maximum_stock?: string
  reorder_quantity?: string
  is_active: boolean
}

export interface PurchaseOrderLine {
  id: number
  item: number
  item_name: string
  item_type: 'stock' | 'service'
  description: string
  quantity: string
  unit_of_measure: string
  unit_price_ugx: string
  discount_percent: string
  tax_percent: string
  line_total_ugx: string
  received_quantity: string
}

export interface PurchaseApproval {
  id: number
  decision: 'approved' | 'rejected'
  notes: string
  decided_by_name: string
  decided_at: string
}

export interface PurchaseOrder {
  id: number
  number: string
  supplier: number
  supplier_name: string
  order_date: string
  expected_delivery_date: string | null
  delivery_location: string
  notes: string
  status: PurchaseOrderStatus
  total_amount_ugx: string
  created_by: number | null
  created_by_name: string
  created_at: string
  items: PurchaseOrderLine[]
  approvals: PurchaseApproval[]
}

export interface GoodsReceiptLine {
  id: number
  purchase_order_line: number
  item_name: string
  quantity_ordered: string
  quantity_received: string
  quantity_rejected: string
  quantity_remaining: string
  unit_cost_ugx: string
  batch_number: string
  expiry_date: string | null
}

export interface GoodsReceipt {
  id: number
  number: string
  purchase_order: number
  purchase_order_number: string
  supplier_name: string
  received_date: string
  received_by: number
  status: 'draft' | 'confirmed' | 'cancelled'
  delivery_notes: string
  confirmed_at: string | null
  created_at: string
  items: GoodsReceiptLine[]
}

export interface PurchaseReturn {
  id: number
  number: string
  supplier: number
  supplier_name: string
  purchase_order: number
  purchase_order_number: string
  invoice: number | null
  return_date: string
  reason: string
  authorized_by: number
  status: 'draft' | 'posted' | 'cancelled'
  created_at: string
  items: Array<{
    id: number
    goods_receipt_line: number
    item_name: string
    quantity: string
    amount_ugx: string
  }>
}

export interface SupplierInvoiceLine {
  id: number
  item: number | null
  item_name: string
  description: string
  quantity: string
  unit_of_measure: string
  unit_price_ugx: string
  discount_percent: string
  tax_percent: string
  subtotal_ugx: string
  discount_ugx: string
  tax_ugx: string
  line_total_ugx: string
}

export interface SupplierInvoice {
  id: number
  supplier: number
  supplier_name: string
  supplier_invoice_number: string
  purchase_order: number | null
  purchase_order_number: string | null
  goods_receipts: number[]
  invoice_date: string
  due_date: string | null
  subtotal_ugx: string
  discount_ugx: string
  tax_ugx: string
  total_ugx: string
  amount_paid_ugx: string
  outstanding_ugx: string
  status: string
  effective_status: string
  attachment: string | null
  notes: string
  created_by: number | null
  posted_at: string | null
  created_at: string
  items: SupplierInvoiceLine[]
}

export interface PaymentAllocation {
  id: number
  invoice: number
  invoice_number: string
  amount_ugx: string
}

export interface SupplierPayment {
  id: number
  number: string
  supplier: number
  supplier_name: string
  payment_date: string
  amount_ugx: string
  method: string
  transaction_reference: string
  payment_account: number
  payment_account_name: string
  notes: string
  recorded_by: number
  reversed_at: string | null
  reversal_reason: string
  created_at: string
  allocations: PaymentAllocation[]
}

export interface FinanceAccount {
  id: number
  code: string
  name: string
  account_type: 'asset' | 'liability' | 'equity' | 'income' | 'expense'
  is_active: boolean
}

export interface PurchasingSettings {
  approval_threshold_ugx: string
  inventory_account: number
  grni_account: number
  payable_account: number
  cash_account: number
  bank_account: number
  expense_account: number
  tax_asset_account: number
  sales_revenue_account: number | null
  accounts_receivable_account: number | null
  sales_tax_liability_account: number | null
  cogs_account: number | null
}

export interface FinanceAccountRow {
  id: number
  code: string
  name: string
  account_type: 'asset' | 'liability' | 'equity' | 'income' | 'expense'
  is_active: boolean
  is_system: boolean
}

export interface FinanceJournalEntry {
  id: number
  reference: string
  source_type: string
  source_id: number
  entry_date: string
  memo: string
  created_by: string
  created_at: string
  debit_ugx: string
  credit_ugx: string
  balanced: boolean
  lines: Array<{
    id: number
    account_id: number
    account_code: string
    account_name: string
    account_type: string
    description: string
    debit_ugx: string
    credit_ugx: string
  }>
}

export type FinanceDeleteRecordType =
  | 'account'
  | 'cash-account'
  | 'transaction'
  | 'cash-transaction'
  | 'asset'
  | 'liability'
  | 'employee'
  | 'payroll'
  | 'livestock'
  | 'production'
  | 'journal'
  | 'period'

export interface FinanceOverviewData {
  period: { start: string; end: string }
  cards: Record<string, string>
  chart: Array<{ month: string; income: string; expenses: string; profit: string }>
}

export interface StaffExpenseCategory {
  id: number
  name: string
}

export interface StaffExpenseRequest {
  id: number
  reference: string
  category_id: number
  category: string
  expense_date: string
  description: string
  amount_ugx: string
  receipt_url: string
  status: 'pending' | 'approved' | 'rejected'
  submitted_by: string
  is_mine: boolean
  submitted_at: string
  reviewed_by: string
  reviewed_at: string
  review_notes: string
  journal_reference: string
  finance_reference: string
}

export interface StaffExpenseWorkspace {
  can_review: boolean
  categories: StaffExpenseCategory[]
  requests: StaffExpenseRequest[]
}

export interface FinanceCashAccount {
  id: number
  name: string
  account_number: string
  kind: 'cash' | 'bank' | 'mobile_money' | 'other'
  finance_account_id: number
  opening_balance_ugx: string
  opening_balance_date: string
  current_balance_ugx: string
  is_active: boolean
}

export interface FinanceAsset {
  id: number
  name: string
  asset_number: string
  department: string
  location: string
  purchase_date: string
  purchase_cost_ugx: string
  acquisition_cost_ugx: string
  acquisition_value_ugx: string
  useful_life_months: number
  salvage_value_ugx: string
  depreciation_method: string
  accumulated_depreciation_ugx: string
  book_value_ugx: string
  is_active: boolean
}

export interface FinanceLiability {
  id: number
  reference: string
  kind: string
  name: string
  lender_or_payee: string
  principal_ugx: string
  interest_rate_percent: string
  opening_date: string
  due_date: string
  outstanding_ugx: string
  is_active: boolean
}

export interface FinanceEmployee {
  id: number
  name: string
  employee_number: string
  phone: string
  email: string
  profile_photo_url?: string
  department: string
  basic_salary_ugx: string
  pay_basis: 'monthly' | 'daily'
  daily_rate_ugx: string
  scheduled_weekdays: number[]
  is_active: boolean
}

export interface StaffEmployee extends FinanceEmployee {
  user_id: number | null
  linked_account: string
  first_name: string
  middle_name: string
  last_name: string
  date_of_birth?: string
  gender?: string
  nationality?: string
  national_id?: string
  address?: string
  emergency_contact_name?: string
  emergency_contact_relationship?: string
  emergency_contact_phone?: string
  department_id: number | null
  position_id: number | null
  position: string
  employment_type: string
  reporting_manager_id: number | null
  reporting_manager: string
  date_hired: string
  contract_start_date: string
  contract_end_date: string
  probation_months: number | null
  work_location: string
  employee_category: string
  payment_method?: string
  bank_name?: string
  bank_account_name?: string
  bank_account_number?: string
  mobile_money_provider?: string
  mobile_money_number?: string
  assignment_history?: StaffEmployeeAssignment[]
}

export interface StaffAccountLinkOption {
  id: number
  username: string
  name: string
  email: string
  linked_employee: { employee_id: number; employee_name: string } | null
}

export interface StaffAccountLinkOptions {
  can_link_accounts: boolean
  accounts: StaffAccountLinkOption[]
}

export interface StaffDepartment {
  id: number
  name: string
  code: string
  description: string
  manager_id: number | null
  manager: string
  is_active: boolean
  employee_count: number
  active_employee_count: number
  position_count: number
  active_position_count: number
  created_at: string
  updated_at: string
}

export interface StaffDepartmentDetails extends StaffDepartment {
  employees: Array<{
    id: number
    name: string
    employee_number: string
    position: string
    is_active: boolean
  }>
  positions: StaffPosition[]
  history: StaffRecordHistory[]
}

export interface StaffPosition {
  id: number
  name: string
  code: string
  department_id: number
  department: string
  job_description: string
  responsibilities: string
  reports_to_id: number | null
  reports_to: string
  is_active: boolean
  employee_count: number
  active_employee_count: number
  active_reporting_position_count: number
  created_at: string
  updated_at: string
}

export interface StaffPositionDetails extends StaffPosition {
  employees: Array<{
    id: number
    name: string
    employee_number: string
    is_active: boolean
  }>
  history: StaffRecordHistory[]
}

export interface StaffRecordHistory {
  id: number
  action: string
  actor: string
  created_at: string
  details: Record<string, unknown>
}

export interface StaffOverviewData {
  total_employees: number
  active_employees: number
  inactive_employees: number
  total_departments: number
  active_departments: number
  total_positions: number
  active_positions: number
  employees_assigned: number
  departments_without_managers: number
  departments_without_employees: number
  by_department: Array<{
    department_id: number | null
    department: string
    count: number
  }>
}

export interface FinancePayroll {
  id: number
  name: string
  start_date: string
  end_date: string
  status: string
  gross_ugx: string
  net_ugx: string
  employees: number
  journal_reference: string
  lines?: FinancePayrollLineSummary[]
}

export interface FinancePayrollLineSummary {
  employee_id: number
  employee_name: string
  net_salary_ugx: string
  calculation: FinancePayrollCalculation
}

export interface FinancePayrollCalculation {
  employee_id: number
  employee_name: string
  employee_number: string
  pay_basis: 'monthly' | 'daily'
  basic_salary_ugx: string
  daily_rate_ugx: string
  hourly_rate_ugx: string
  scheduled_days: number
  days_worked: number
  missed_days: number
  short_hours: string
  overtime_hours: string
  overtime_ugx: string
  missed_day_deduction_ugx: string
  short_hours_deduction_ugx: string
  task_deduction_ugx?: string
  task_deductions?: Array<{
    task_id: number
    title: string
    hours: string
    amount_ugx: string
    approved_by_id: number
  }>
  deductions_ugx: string
  advance_repayment_ugx: string
  paye_ugx: string
  nssf_ugx: string
  net_salary_ugx: string
  attendance: Array<{
    date: string
    status: string
    worked_hours: string
    check_in_time: string
    check_out_time: string
    note: string
  }>
  advance_repayments?: Array<{
    request_id: number
    reference: string
    amount_ugx: string
    account_id: number
  }>
}

export interface FinancePayrollAttendanceRecord {
  id: number
  employee_id: number
  employee_name: string
  employee_number: string
  date: string
  status: 'present' | 'absent' | 'late' | 'half_day' | 'on_leave'
  worked_hours: string
  check_in_time: string
  check_out_time: string
  note: string
  updated_at: string
}

export type EmployeeRequestType = 'salary_payment' | 'salary_advance'
export type EmployeeRequestStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'partially_approved'
  | 'rejected'
  | 'paid'
  | 'cancelled'

export interface EmployeeRequestHistory {
  id: number
  action: string
  previous_status: string
  new_status: string
  amount_ugx: string
  comments: string
  details: Record<string, unknown>
  actor: string
  created_at: string
}

export interface EmployeeSelfServiceRequest {
  id: number
  reference: string
  request_type: EmployeeRequestType
  employee_id: number
  employee_name: string
  employee_number: string
  department: string
  position: string
  payroll_id: number | null
  payroll_period: string
  payroll_start_date: string
  payroll_end_date: string
  submitted_at: string
  amount_requested_ugx: string
  amount_approved_ugx: string
  amount_disbursed_ugx: string
  reason: string
  message: string
  status: EmployeeRequestStatus
  management_comments: string
  repayment_per_period_ugx: string
  repayment_start_period: string
  advance_account: string
  disbursements: Array<{
    amount_ugx: string
    payment_date: string
    cash_account: string
    cash_reference: string
    journal_reference: string
  }>
  history: EmployeeRequestHistory[]
  employee_context?: {
    attendance: Array<{
      date: string
      status: string
      worked_hours: string
      note: string
    }>
    payroll: null | {
      period: string
      status: string
      basic_salary_ugx: string
      allowances_ugx: string
      deductions_ugx: string
      net_salary_ugx: string
      paid_ugx: string
      outstanding_ugx: string
    }
  }
}

export interface EmployeeSelfServiceOverviewData {
  employee: {
    id: number
    name: string
    employee_number: string
    profile_photo_url: string
    department: string
    position: string
    employment_type: string
  }
  current_pay: {
    pay_basis: 'monthly' | 'daily'
    basic_salary_ugx: string
    daily_rate_ugx: string
  }
  attendance_summary: {
    days_worked: number
    days_absent: number
    days_late: number
    approved_leave_days: number
    month: string
    daily: Array<{ date: string; status: string; worked_hours: string }>
  }
  salary_status: string
  outstanding_salary_ugx: string
  pending_payment_requests: number
  pending_advance_requests: number
  recent_activity: Array<{
    type: string
    date: string
    reference: string
    description: string
    amount_ugx: string
    status: string
  }>
}

export interface EmployeeSalaryData {
  current_pay: EmployeeSelfServiceOverviewData['current_pay']
  payrolls: Array<{
    payroll_id: number
    period: string
    start_date: string
    end_date: string
    status: string
    basic_salary_ugx: string
    allowances_ugx: string
    overtime_ugx: string
    deductions_ugx: string
    advance_repayment_ugx: string
    paye_ugx: string
    nssf_ugx: string
    net_salary_ugx: string
    paid_ugx: string
    outstanding_ugx: string
    payment_date: string
  }>
}

export interface EmployeeSelfServicePage<T> {
  count: number
  page: number
  page_size: number
  results: T[]
  month?: string
  monthly_totals?: {
    days_worked: number
    days_absent: number
    days_late: number
    leave_days: number
    hours_worked: string
  }
  cash_accounts?: Array<{
    id: number
    name: string
    kind: string
    balance_ugx: string
  }>
  advance_accounts?: Array<{
    id: number
    code: string
    name: string
  }>
}

export type StaffTaskStatus = 'assigned' | 'submitted' | 'rejected' | 'confirmed'

export interface StaffTask {
  id: number
  title: string
  description: string
  employee_id: number
  employee_name: string
  due_date: string
  allotted_hours: string
  visible_to_employees: boolean
  status: StaffTaskStatus
  completion_comment: string
  review_comment: string
  created_by: string
  created_at: string
  submitted_at: string | null
  reviewed_at: string | null
  payroll_review_candidate: boolean
  deduction_approved: boolean
  deduction_amount_ugx: string | null
  payroll_applied: boolean
  can_complete: boolean
  can_review: boolean
  can_approve_deduction: boolean
}

export interface StaffTasksWorkspace {
  tasks: StaffTask[]
  employees: Array<{ id: number; name: string }>
  can_manage: boolean
  is_superuser: boolean
  summary: {
    open: number
    awaiting_review: number
    payroll_review: number
  }
}

export interface StaffLeaveRequest {
  id: number
  employee_id: number
  employee: string
  department: string
  leave_type: 'annual' | 'sick' | 'unpaid' | 'other'
  start_date: string
  end_date: string
  reason: string
  status: 'pending' | 'approved' | 'rejected' | 'more_info'
  manager_comments: string
  submitted_at: string
  reviewed_at: string | null
}

export interface EmployeeAttendanceRecord {
  id: number
  date: string
  check_in_time: string
  check_out_time: string
  status: string
  worked_hours: string
  note: string
}

export interface FinancePayrollPreview {
  start_date: string
  end_date: string
  gross_ugx: string
  net_ugx: string
  preview_hash: string
  lines: FinancePayrollCalculation[]
}

export interface FinanceReport {
  report: string
  period: { start: string; end: string }
  rows: Array<Record<string, string | number>>
  cards?: Record<string, string>
  revenue?: string
  expenses?: string
  net_profit?: string
  total_debit?: string
  total_credit?: string
}

export interface PurchasingDashboard {
  range: { start: string; end: string }
  metrics: {
    total_purchases_ugx: string
    total_spent_ugx: string
    outstanding_supplier_balances_ugx: string
    active_suppliers: number
    pending_purchase_orders: number
    orders_awaiting_delivery: number
    unpaid_supplier_invoices: number
    payments_this_month_ugx: string
  }
  monthly_trend: Array<{ month: string; total: string; count: number }>
  recent_purchases: SupplierInvoice[]
  recent_payments: SupplierPayment[]
  pending_deliveries: PurchaseOrder[]
  outstanding_invoices: SupplierInvoice[]
}

export interface SupplierStatement {
  supplier: Supplier
  entries: Array<{
    date: string
    type: string
    reference: string
    description: string
    debit_ugx: string
    credit_ugx: string
  }>
  outstanding_balance_ugx: string
}
