export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'partially_delivered'
  | 'completed'
  | 'cancelled'

export type ReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'checked_in'
  | 'completed'

export type ReservationSource = 'website' | 'walk_in' | 'phone' | 'staff'
export type PaymentStatus = 'unpaid' | 'partial' | 'paid'
export type PaymentMethod =
  | 'cash'
  | 'card_at_counter'
  | 'mobile_money'
  | 'bank_transfer'
  | 'other'

export type SalesDocumentCategory = 'menu' | 'cottage' | 'others'
export type SalesDocumentType = 'invoice' | 'receipt'

export interface Category {
  id: number
  name: string
  slug: string
  description: string
  parent: number | null
  path: string
  image_url?: string
  icon?: string
  sort_order: number
  is_visible: boolean
  is_active?: boolean
  item_count: number
  total_item_count: number
  created_at?: string
  updated_at?: string
}

export interface ProductCategoryAssignment {
  id: number
  name: string
  slug: string
  path: string
  parent: number | null
  is_visible: boolean
  sort_order: number
}

export interface Product {
  id: number
  name: string
  slug: string
  category_id: number
  category_name: string
  category_ids?: number[]
  categories?: ProductCategoryAssignment[]
  category_path?: string
  description: string
  price_ugx: number
  sku?: string
  barcode?: string
  purchase_cost_ugx?: number
  product_type?: 'sellable' | 'inventory' | 'service' | 'composite'
  unit_of_measure?: string
  track_stock?: boolean
  allow_sales?: boolean
  allow_purchase?: boolean
  recipe_enabled?: boolean
  batch_tracking?: boolean
  expiry_tracking?: boolean
  minimum_stock_level?: number
  preferred_supplier?: number | null
  default_purchase_unit?: string
  default_consumption_unit?: string
  default_selling_unit?: string
  stock_deduction_stage?: 'confirmed' | 'prepared' | 'completed'
  image_url: string
  is_available: boolean
  is_menu_visible: boolean
  is_featured: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

export interface LodgeImage {
  id: number
  image_url: string
  sort_order: number
}

export interface Lodge {
  id: number
  name: string
  slug: string
  description: string
  capacity: number
  min_nights: number
  max_nights: number
  min_advance_days: number
  max_advance_days: number
  checkin_weekdays: number[]
  image_url: string
  images: LodgeImage[]
  is_active: boolean
}

export interface OrderItem {
  id: number
  product_name: string
  product_image_url: string
  unit_price_ugx: number
  quantity: number
  line_total_ugx: number
}

export interface Order {
  id: number
  number: string
  status: OrderStatus
  order_type: 'dine_in' | 'lodge' | 'farm_sale' | 'external_business'
  location: string
  guest_name: string
  phone: string
  email: string
  payment_method: 'cash' | 'card_at_counter' | 'mobile_money'
  payment_status: PaymentStatus
  amount_paid_ugx: number
  balance_ugx: number
  note: string
  cancellation_reason: string
  total_ugx: number
  created_at: string
  items: OrderItem[]
}

export interface ExternalMenuProduct {
  id: number
  name: string
  price_ugx: number
  recipe: string
  ingredient_cost_ugx: string
  preparation_cost_ugx: string
  estimated_cost_ugx: string
  image_url: string
}

export interface ExternalInventoryLocation {
  id: number
  name: string
  code: string
}

export interface ExternalOrderIngredient {
  id: number
  order_item_id: number
  item_id: number
  item: string
  sku: string
  unit: string
  location_id: number
  location: string
  required_quantity: string
  available_quantity: string
  on_hand_quantity: string
  reserved_quantity: string
  consumed_quantity: string
  unit_cost_ugx: string
  total_cost_ugx: string
  sufficient: boolean
  movement_reference: string
}

export interface ExternalOrderItem {
  id: number
  product_id: number | null
  product_name: string
  quantity: number
  delivered_quantity: number
  remaining_quantity: number
  unit_price_ugx: number
  line_total_ugx: number
  special_instructions: string
  ingredient_cost_ugx: number
  preparation_cost_ugx: number
  ingredients: ExternalOrderIngredient[]
}

export interface ExternalOrderDelivery {
  id: number
  reference: string
  status: 'dispatched' | 'delivered'
  delivery_date: string
  delivery_person: string
  received_by: string
  notes: string
  created_at: string
  items: Array<{
    order_item_id: number
    product_name: string
    quantity: number
  }>
}

export interface ExternalBusinessOrder {
  id: number
  reference: string
  status: OrderStatus
  order_date: string
  required_delivery_date: string
  payment_due_date: string
  business_name: string
  contact_person: string
  phone: string
  delivery_address: string
  delivery_notes: string
  special_instructions: string
  inventory_location_id: number | null
  inventory_location: string
  subtotal_ugx: number
  discount_ugx: number
  tax_rate_percent: string
  tax_ugx: number
  delivery_charge_ugx: number
  total_ugx: number
  amount_paid_ugx: number
  balance_ugx: number
  can_prepare_completely: boolean
  insufficient_ingredients: Array<{
    item: string
    required_quantity: string
    available_quantity: string
    sufficient: boolean
  }>
  items: ExternalOrderItem[]
  ingredients: ExternalOrderIngredient[]
  deliveries: ExternalOrderDelivery[]
  invoice: null | {
    id: number
    number: string
    due_date: string
    total_ugx: number
    amount_paid_ugx: number
    balance_ugx: number
  }
  activity: Array<{
    action: string
    details: Record<string, unknown>
    actor: string
    created_at: string
  }>
  created_at: string
}

export interface ExternalOrderReport {
  period: { start: string; end: string }
  summary: {
    orders: number
    sales_ugx: number
    cost_ugx: number
    gross_profit_ugx: number
    paid_ugx: number
    outstanding_ugx: number
  }
  rows: Array<Record<string, string | number>>
  breakdowns: {
    sales_by_item: Array<Record<string, string | number>>
    sales_by_customer: Array<Record<string, string | number>>
    ingredient_consumption: Array<Record<string, string | number>>
    outstanding_invoices: Array<Record<string, string | number>>
    payments_received: Array<Record<string, string | number>>
  }
}

export interface ChatConversation {
  id: number
  guest_name: string
  email: string
  updated_at: string
  unread_count: number
  last_message_body: string
  last_message_sender: 'customer' | 'staff' | ''
  last_message_at: string | null
}

export interface ChatMessage {
  id: number
  sender: 'customer' | 'staff'
  body: string
  created_at: string
}

export interface SupportTicket {
  id: number
  name: string
  email: string
  phone: string
  subject: string
  message: string
  email_sent: boolean
  created_at: string
}

export type ServiceInquiryType =
  | 'art-crafts'
  | 'night-camping'
  | 'outside-catering'
  | 'fort-portal-tours'

export interface ServiceInquiry {
  id: number
  service_type: ServiceInquiryType
  service_type_label: string
  name: string
  email: string
  phone: string
  message: string
  created_at: string
}

export interface Reservation {
  id: number
  reference: string
  status: ReservationStatus
  lodge: number
  lodge_name: string
  guest_name: string
  email: string
  phone: string
  check_in: string
  check_out: string
  adults: number
  children: number
  total_due_ugx: number
  nightly_rate_ugx: number | null
  amount_paid_ugx: number
  balance_ugx: number
  payment_status: PaymentStatus
  note: string
  cancellation_reason: string
  occasion: string
  source: ReservationSource
  created_at: string
  updated_at: string
}

export type ReservationInput = Pick<
  Reservation,
  | 'status'
  | 'source'
  | 'lodge'
  | 'guest_name'
  | 'email'
  | 'phone'
  | 'check_in'
  | 'check_out'
  | 'adults'
  | 'children'
  | 'total_due_ugx'
  | 'note'
  | 'occasion'
>

export interface PaymentReceipt {
  id: number
  receipt_number: string
  customer_name: string
  customer_email: string
  order_number: string | null
  reservation_reference: string | null
  method: PaymentMethod
  method_label: string
  transaction_reference: string
  amount_ugx: number
  total_due_ugx: number
  paid_to_date_ugx: number
  balance_ugx: number
  payment_status: Exclude<PaymentStatus, 'unpaid'>
  verified_at: string
}

export interface PaymentRecordInput {
  order_id?: number
  reservation_id?: number
  amount_ugx: number
  method: PaymentMethod
  transaction_reference: string
}

export interface PaymentRecordResponse extends PaymentReceipt {
  email_available: boolean
  email_sent: boolean
  review_email_sent: boolean | null
}

export interface POSProduct {
  id: number
  slug: string
  name: string
  category_id: number
  category_name: string
  price_ugx: number
  image_url: string
  sku: string
  barcode: string
  description?: string
  unit_of_measure?: string
  stock_quantity?: number | null
}

export interface POSCheckoutInput {
  guest_name?: string
  phone?: string
  email?: string
  payment_method: 'cash' | 'card_at_counter' | 'mobile_money'
  transaction_reference?: string
  idempotency_key?: string
  individual_identifiers?: string[]
  items: { product: string; quantity: number }[]
}

export interface POSCheckoutResponse {
  order: Order
  payment: PaymentReceipt
  email_available: boolean
}

export interface POSResolveResponse {
  type: 'product' | 'individual'
  identifier: string
  status: string
  batch?: string
  batch_number?: string
  expiry_date?: string | null
  product: POSProduct
}

export interface LabelBatch {
  id: number
  reference: string
  product: {
    id: number
    name: string
    sku: string
    barcode: string
    image_url: string
  }
  code_type: 'barcode' | 'product_qr' | 'individual_qr' | 'both'
  template: string
  quantity_generated: number
  quantity_printed: number
  quantity_attached: number
  quantity_unused: number
  quantity_damaged: number
  quantity_lost: number
  quantity_returned: number
  quantity_voided: number
  label_width_mm: string
  label_height_mm: string
  displayed_price_ugx: number
  batch_number: string
  expiry_date: string | null
  status: string
  printed_at: string | null
  created_at: string
  identifiers: Array<{
    identifier: string
    status: string
    qr_payload: string
    barcode_payload: string
  }>
}

export interface LabelResolveResponse {
  type: 'product' | 'individual'
  identifier: string
  status: string
  batch?: string
  batch_number?: string
  expiry_date?: string | null
  product: {
    id: number
    name: string
    slug: string
    sku: string
    barcode: string
    category_name: string
    price_ugx: number
    image_url: string
    unit_of_measure: string
    description: string
  }
}

export interface SalesDocumentItem {
  id: number
  product_id: number | null
  description: string
  quantity: number
  charge_mode: 'quantity' | 'days_nights' | 'one_time'
  unit_cost_ugx: number
  line_total_ugx: number
}

export interface InvoiceResponsiblePerson {
  id: number
  name: string
}

export interface SalesDocument {
  id: number
  number: string
  category: SalesDocumentCategory
  document_type: SalesDocumentType
  customer_name: string
  company_name: string
  customer_email: string
  customer_phone: string
  service: string
  location: string
  document_date: string
  due_date: string | null
  start_date: string | null
  end_date: string | null
  note: string
  booking_details: Record<string, unknown>
  payment_method: PaymentMethod
  amount_paid_ugx: number
  total_ugx: number
  balance_ugx: number
  lodge: number | null
  lodge_name: string
  reservation: number | null
  reservation_reference: string
  invoice_email_status: '' | 'pending' | 'sent' | 'failed'
  invoice_email_recipient: string
  invoice_email_last_attempt_at: string | null
  invoice_email_sent_at: string | null
  invoice_email_error: string
  created_at: string
  items: SalesDocumentItem[]
}

export interface SalesDocumentInput {
  document_type: SalesDocumentType
  customer_name: string
  company_name?: string
  customer_email: string
  customer_phone: string
  service: string
  location: string
  document_date: string
  due_date?: string | null
  start_date?: string | null
  end_date?: string | null
  note: string
  booking_details?: Record<string, unknown>
  payment_method: PaymentMethod
  amount_paid_ugx: number
  lodge_id?: number
  reservation_id?: number
  items: {
    product_id?: number
    description: string
    quantity: number
    charge_mode?: 'quantity' | 'days_nights' | 'one_time'
    unit_cost_ugx: number
  }[]
}

export interface LodgeBlockout {
  id: number
  lodge: number
  lodge_name: string
  start_date: string
  end_date: string
  reason: string
  created_at: string
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export type OutgoingEmailStatus = 'sending' | 'sent' | 'failed'

export interface OutgoingEmailAttachment {
  id: number
  file_name: string
  size_bytes: number
  content_type: string
  download_url: string
}

export interface OutgoingEmail {
  id: number
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  body_html: string
  body_text: string
  status: OutgoingEmailStatus
  from_email: string
  created_at: string
  updated_at: string
  sent_at: string | null
  attempt_count: number
  last_error: string
  attachments: OutgoingEmailAttachment[]
}

export interface OutgoingEmailDraft {
  id: number
  status: 'draft' | 'sent'
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  body_html: string
  body_text: string
  created_at: string
  updated_at: string
  sent_email_id: number | null
  attachments: OutgoingEmailAttachment[]
}

export interface DashboardData {
  orders_total: number
  orders_by_status: Partial<Record<OrderStatus, number>>
  new_orders: number
  pending_reservations: number
  reservations_total: number
  reservations_by_status: Partial<Record<ReservationStatus, number>>
  activity_trend?: Array<{
    date: string
    orders: number
    reservations: number
  }>
  products_total: number
  categories_total: number
  lodges_total: number
  recent_orders: Order[]
  recent_reservations: Reservation[]
}

export interface WebsiteTrafficDashboardData {
  days: 7 | 30 | 90
  generated_at: string
  active_window_minutes: number
  metrics: {
    visitors: number
    sessions: number
    page_views: number
    active_visitors: number
    registered_customers: number
    customers_in_period: number
    active_customers: number
    new_customers: number
  }

  traffic_by_day: Array<{
    date: string
    page_views: number
    visitors: number
  }>
  top_pages: Array<{
    page_path: string
    page_views: number
    visitors: number
  }>
  referrers: Array<{
    name: string
    sessions: number
  }>
  devices: Array<{
    device_type: string
    sessions: number
  }>
  events_by_type: Array<{
    event_name: string
    count: number
  }>
  recent_events: Array<{
    event_name: string
    page_path: string
    target_path: string
    target_host: string
    session__device_type: string
    created_at: string
  }>
}

export type CustomerReviewStatus = 'pending' | 'published' | 'hidden'

export interface StaffReviewRow {
  id: number
  reviewer_name: string
  email: string
  product_id: number | null
  product_name: string | null
  lodge_id: number | null
  lodge_name: string | null
  rating: number
  comment: string
  status: CustomerReviewStatus
  created_at: string
}

export interface StaffReviewWorkspace {
  count: number
  next: string | null
  previous: string | null
  results: StaffReviewRow[]
  stats: {
    total: number
    pending: number
    published: number
    hidden: number
    average_rating: number | null
  }
  products: Array<{ id: number; name: string }>
  review_url: string
}

export interface ReviewRequestCustomerOption {
  id: number
  name: string
  email: string
  phone: string
}

export interface ReviewRequestOptions {
  customers: ReviewRequestCustomerOption[]
  products: Array<{ id: number; name: string; group: 'food' | 'farm' | 'service' }>
  lodges: Array<{ id: number; name: string }>
}

export interface StaffReviewRequest {
  id: number
  customer_name: string
  email: string
  phone: string
  target_type: 'product' | 'lodge'
  target_name: string
  note: string
  created_at: string
  sent_at: string | null
  opened_at: string | null
  completed_at: string | null
  status: 'pending' | 'sent' | 'opened' | 'completed'
  created_by_name: string
  rating: number | null
  comment: string
  url?: string
}

export interface CustomerActivityCounts {
  orders: number
  reservations: number
  reviews: number
  chats: number
  support_tickets: number
  service_inquiries: number
}

export interface CustomerDirectoryRow {
  id: number | string
  kind: 'account' | 'guest'
  username: string
  email: string
  full_name: string
  phone: string
  is_active: boolean | null
  date_joined: string | null
  last_login: string | null
  counts: CustomerActivityCounts
  last_activity: string | null
}

export interface CustomerOrderDetails {
  id: number
  number: string
  status: string
  order_type: string
  location: string
  guest_name: string
  phone: string
  email: string
  business_name: string
  contact_person: string
  delivery_address: string
  delivery_notes: string
  order_date: string
  required_delivery_date: string | null
  payment_due_date: string | null
  discount_ugx: number
  tax_rate_percent: string
  tax_ugx: number
  delivery_charge_ugx: number
  payment_method: string
  payment_status: string
  note: string
  cancellation_reason: string
  total_ugx: number
  created_at: string
  items: Array<{
    product_name: string
    unit_price_ugx: number
    quantity: number
    line_total_ugx: number
    preparation_instructions: string
  }>
  payments: Array<{
    amount_ugx: number
    method: string
    transaction_reference: string
    status: string
    verified_at: string
  }>
}

export interface CustomerReservationDetails {
  id: number
  reference: string
  lodge: string
  status: string
  guest_name: string
  email: string
  phone: string
  check_in: string
  check_out: string
  adults: number
  children: number
  total_due_ugx: number
  nightly_rate_ugx: number | null
  note: string
  cancellation_reason: string
  occasion: string
  source: string
  created_at: string
  payments: Array<{
    amount_ugx: number
    method: string
    transaction_reference: string
    status: string
    verified_at: string
  }>
}

export interface CustomerDetails {
  customer: {
    kind: 'account' | 'guest'
    account: {
      id: number
      username: string
      email: string
      first_name: string
      last_name: string
      full_name: string
      phone: string
      is_active: boolean
      date_joined: string
      last_login: string | null
      created_at: string
      updated_at: string
    } | null
    email: string
    full_name: string
    phone: string
    activity: {
      counts: CustomerActivityCounts
      last_activity: string | null
      full_name: string
      phone: string
    }
  }
  orders: CustomerOrderDetails[]
  reservations: CustomerReservationDetails[]
  reviews: Array<{
    id: number
    target_type: string
    target_name: string
    reviewer_name: string
    reviewer_photo_url: string
    rating: number
    comment: string
    created_at: string
  }>
  communications: {
    chats: Array<{
      guest_name: string
      created_at: string
      updated_at: string
      messages: Array<{
        sender: string
        body: string
        created_at: string
      }>
    }>
    support_tickets: Array<{
      name: string
      email: string
      phone: string
      subject: string
      message: string
      email_sent: boolean
      created_at: string
    }>
    service_inquiries: Array<{
      service_type: string
      name: string
      email: string
      phone: string
      message: string
      created_at: string
    }>
  }
  sales_documents: Array<{
    number: string
    category: string
    document_type: string
    customer_name: string
    customer_email: string
    customer_phone: string
    document_date: string
    total_ugx: number
    amount_paid_ugx: number
    created_at: string
  }>
  analytics_sessions: Array<{
    current_path: string
    device_type: string
    started_at: string
    last_seen_at: string
  }>
}

export interface CustomerErasureResult {
  erased: boolean
  account_deleted: boolean
  financial_records_retained: boolean
  records: {
    orders_anonymized: number
    reservations_anonymized: number
    sales_documents_anonymized: number
    reviews_deleted: number
    chats_deleted: number
    support_tickets_deleted: number
    service_inquiries_deleted: number
  }
}

export interface InventoryOverviewSummary {
  metrics: {
    inventory_value: number | string
    low_stock: number
    out_of_stock: number
    expiring_items: number
  }
}

export type LodgeInput = Omit<Lodge, 'id' | 'slug' | 'images'> & {
  remove_image_ids?: number[]
}

export interface LoginResponse {
  token: string
  username: string
  must_change_password: boolean
}

export interface StaffCommunicationUser {
  id: number
  name: string
  username: string
  email: string
  department: string
  position: string
  status: 'available' | 'away' | 'busy' | 'do_not_disturb' | 'offline'
  is_online: boolean
}

export interface StaffCommunicationMessage {
  id: number
  conversation_id: string
  sender_id: number
  sender_name: string
  content: string
  created_at: string
  delivered_at: string | null
  read_at: string | null
  is_mine: boolean
}

export interface StaffCommunicationConversation {
  id: string
  user: StaffCommunicationUser
  last_message: StaffCommunicationMessage | null
  unread_count: number
  updated_at: string
}

export interface StaffCommunicationAdminConversation {
  id: string
  participants: StaffCommunicationUser[]
  message_count: number
  updated_at: string
}

export interface StaffCommunicationSettings {
  messaging_enabled: boolean
  can_manage: boolean
}

export interface StaffCommunicationSocketTicket {
  ticket: string
  expires_at: string
  path: string
}

export interface StaffCommunicationPreferences {
  notify_messages: boolean
}

export interface StaffCommunicationPresence {
  status: 'available' | 'away' | 'busy' | 'do_not_disturb'
  last_seen_at: string
}

export interface StaffAccount {
  username: string
  email: string
  first_name: string
  last_name: string
  is_superuser: boolean
  must_change_password: boolean
}

export interface StaffUser {
  id: number
  username: string
  email: string
  first_name: string
  last_name: string
  is_active: boolean
  is_superuser: boolean
  date_joined: string
  last_login: string | null
  must_change_password: boolean
  roles: string[]
}

export interface StaffCreateInput {
  username: string
  email: string
  first_name: string
  last_name: string
  roles?: string[]
}

export interface TemporaryPasswordResponse {
  staff: StaffUser
  temporary_password: string
}

export interface SystemConfiguration {
  business_name: string
  trading_name: string
  business_logo_url: string
  business_address: string
  district: string
  city: string
  country: string
  business_phone: string
  business_email: string
  website: string
  registration_number: string
  tax_identification_number: string
  business_description: string
  authorized_representative: string
  default_currency: string
  date_format: 'DMY' | 'MDY' | 'YMD'
  time_format: '12h' | '24h'
  time_zone: string
  financial_year_start_month: number
  number_locale: string
  updated_at: string
}

export interface SettingsCapabilities {
  can_manage_business: boolean
  can_manage_users: boolean
  can_manage_accounting: boolean
}

export interface SystemConfigurationResponse {
  configuration: SystemConfiguration
  capabilities: SettingsCapabilities
}

export interface StaffRole {
  id: number
  name: string
  user_count: number
  permission_count: number
  pages?: string[]
}

export interface StaffRoleCreateInput {
  name: string
}

export interface PageAccessOption {
  id: string
  label: string
}

export interface StaffRolePageAccess {
  pages: PageAccessOption[]
  roles: StaffRole[]
}

export interface StaffPageAccess {
  pages: string[]
  roles: string[]
  is_superuser: boolean
}

export interface TransactionalDataSummary {
  orders: number
  reservations: number
  payments: number
  payment_receipts: number
  order_items: number
  customer_reviews: number
  stock_deduction_records: number
  linked_sales_documents: number
  inventory_movements_preserved: number
  journal_entries_preserved: number
  cash_transactions_preserved: number
}

export interface TransactionalDataPurgeResult {
  deleted: {
    orders: number
    reservations: number
    payments: number
    payment_receipts: number
    order_items: number
    customer_reviews: number
    stock_deduction_records: number
  }
  preserved: {
    sales_documents: number
    inventory_movements: number
    journal_entries: number
    cash_transactions: number
  }
}

export interface SettingsAuditEntry {
  id: number
  category: string
  target_type: string
  target_id: string
  changes: Record<string, { old: unknown; new: unknown }>
  source: string
  actor: string
  created_at: string
}

export type ProductInput = Omit<
  Product,
  | 'id'
  | 'slug'
  | 'category_name'
  | 'categories'
  | 'created_at'
  | 'updated_at'
> & { category_ids: number[] }

export type CategoryInput = Pick<
  Category,
  'name' | 'slug' | 'description' | 'parent' | 'sort_order' | 'is_visible'
>

export type StaffNotificationCategory =
  | 'staff'
  | 'inventory'
  | 'approvals'
  | 'payments'
  | 'reservations'
  | 'orders'
  | 'system'

export interface StaffNotificationItem {
  id: number
  category: StaffNotificationCategory
  priority: 'normal' | 'important' | 'urgent'
  title: string
  message: string
  related_type: string
  related_id: string
  action_url: string
  page: string
  target_reference: string
  read_at: string | null
  created_at: string
}

export interface StaffNotificationPage {
  count: number
  page: number
  page_size: number
  unread_count: number
  results: StaffNotificationItem[]
}

export interface StaffNotificationPreferences {
  categories: Array<{ id: StaffNotificationCategory; label: string }>
  enabled_categories: StaffNotificationCategory[] | null
  in_app_enabled: boolean
  push_enabled: boolean
  sound_enabled: boolean
  reminder_interval_hours: number
  can_manage_announcements: boolean
}

export interface StaffAnnouncement {
  id: number
  title: string
  message: string
  priority: 'normal' | 'important' | 'urgent'
  audience: 'all' | 'departments' | 'employees'
  department_ids: number[]
  employee_ids: number[]
  publish_at: string
  dispatched_at: string | null
}

export interface StaffAnnouncementWorkspace {
  announcements: StaffAnnouncement[]
  departments: Array<{ id: number; name: string }>
  employees: Array<{ id: number; name: string; department_id: number | null }>
}

export interface StaffNotificationActivityItem extends StaffNotificationItem {
  recipient: string
  recipient_id: number
  push_status: 'not_requested' | 'sent' | 'failed'
}

export interface StaffNotificationActivityPage {
  count: number
  page: number
  page_size: number
  results: StaffNotificationActivityItem[]
}
