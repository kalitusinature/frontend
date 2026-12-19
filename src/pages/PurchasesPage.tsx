import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDownToLine,
  Building2,
  Check,
  ChevronDown,
  ClipboardList,
  FileText,
  PackagePlus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Truck,
  Wallet,
} from 'lucide-react'
import { api } from '../api'
import { EmptyState, ErrorState, FormActions, FormField, LoadingState, Modal, PageHeading } from '../components/ui'
import type { Product } from '../types'
import type {
  FinanceAccount,
  GoodsReceipt,
  PurchaseOrder,
  PurchaseReturn,
  PurchasingDashboard,
  PurchasingItem,
  PurchasingSettings,
  PurchasingTab,
  Supplier,
  SupplierCategory,
  SupplierInvoice,
  SupplierPayment,
  SupplierStatement,
} from '../purchasingTypes'
import { formatNumber, formatUGX } from '../utils'
import './PurchasesPage.css'

type OrderLineDraft = {
  item: string
  quantity: string
  unit_of_measure: string
  unit_price_ugx: string
  discount_percent: string
  tax_percent: string
}

type InvoiceLineDraft = OrderLineDraft & { description: string }

const emptyOrderLine = (): OrderLineDraft => ({
  item: '',
  quantity: '1',
  unit_of_measure: 'each',
  unit_price_ugx: '',
  discount_percent: '0',
  tax_percent: '0',
})

const emptyInvoiceLine = (): InvoiceLineDraft => ({
  ...emptyOrderLine(),
  description: '',
})

const today = () => new Date().toISOString().slice(0, 10)
const monthStart = () => `${today().slice(0, 7)}-01`
const amount = (value: string | number | undefined) => formatUGX(Number(value || 0))
const showDate = (value?: string | null) => value ? value.slice(0, 10) : '—'
const errorText = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)

const tabs: Array<{ id: PurchasingTab; label: string; icon: typeof ShoppingCart }> = [
  { id: 'overview', label: 'Overview', icon: ClipboardList },
  { id: 'purchase-orders', label: 'Purchase Orders', icon: ShoppingCart },
  { id: 'goods-received', label: 'Goods Received', icon: Truck },
  { id: 'supplier-invoices', label: 'Supplier Invoices', icon: FileText },
  { id: 'suppliers', label: 'Suppliers', icon: Building2 },
  { id: 'supplier-payments', label: 'Supplier Payments', icon: Wallet },
]

export function PurchasesPage({
  token,
  notify,
  initialTab = 'overview',
  initialSearch = '',
}: {
  token: string
  notify: (message: string) => void
  initialTab?: PurchasingTab
  initialSearch?: string
}) {
  const [activeTab, setActiveTab] = useState<PurchasingTab>(initialTab)
  const [range, setRange] = useState('month')
  const [customStart, setCustomStart] = useState(monthStart())
  const [customEnd, setCustomEnd] = useState(today())
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState(initialSearch)
  const [dialog, setDialog] = useState<
    'supplier' | 'item' | 'order' | 'receive' | 'invoice' | 'payment' | 'return' | 'reverse' | 'profile' | null
  >(null)
  const [dashboard, setDashboard] = useState<PurchasingDashboard | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [supplierCategories, setSupplierCategories] = useState<SupplierCategory[]>([])
  const [items, setItems] = useState<PurchasingItem[]>([])
  const [menuProducts, setMenuProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [receipts, setReceipts] = useState<GoodsReceipt[]>([])
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([])
  const [payments, setPayments] = useState<SupplierPayment[]>([])
  const [returns, setReturns] = useState<PurchaseReturn[]>([])
  const [accounts, setAccounts] = useState<FinanceAccount[]>([])
  const [settings, setSettings] = useState<PurchasingSettings | null>(null)

  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null)
  const [supplierDraft, setSupplierDraft] = useState({
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    tin: '',
    category_name: '',
    payment_terms: '',
    payment_details: '',
    notes: '',
    is_active: true,
    products: [] as number[],
  })
  const [editingItem, setEditingItem] = useState<PurchasingItem | null>(null)
  const [itemDraft, setItemDraft] = useState({
    name: '',
    sku: '',
    category: '',
    item_type: 'stock' as 'stock' | 'service',
    unit_of_measure: 'each',
    linked_menu_product: '',
    expense_account: '',
    reorder_level: '0',
    is_active: true,
  })
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null)
  const [editingInvoice, setEditingInvoice] = useState<SupplierInvoice | null>(null)
  const [orderDraft, setOrderDraft] = useState({
    supplier: '',
    order_date: today(),
    expected_delivery_date: '',
    delivery_location: '',
    notes: '',
    items: [emptyOrderLine()] as OrderLineDraft[],
  })
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null)
  const [receiptDraft, setReceiptDraft] = useState({
    received_date: today(),
    delivery_notes: '',
    items: [] as Array<{
      purchase_order_line: number
      item_name: string
      quantity_ordered: string
      quantity_remaining: string
      quantity_received: string
      quantity_rejected: string
      unit_cost_ugx: string
      batch_number: string
      expiry_date: string
    }>,
  })
  const [unconfirmedReceiptId, setUnconfirmedReceiptId] = useState<number | null>(null)
  const [invoiceDraft, setInvoiceDraft] = useState({
    supplier: '',
    purchase_order: '',
    goods_receipts: [] as number[],
    supplier_invoice_number: '',
    invoice_date: today(),
    due_date: '',
    notes: '',
    items: [emptyInvoiceLine()] as InvoiceLineDraft[],
  })
  const [invoiceAttachment, setInvoiceAttachment] = useState<File | null>(null)
  const [paymentDraft, setPaymentDraft] = useState({
    supplier: '',
    payment_date: today(),
    method: 'cash',
    payment_account: '',
    transaction_reference: '',
    notes: '',
    allocations: [{ invoice: '', amount_ugx: '' }],
  })
  const [returnContext, setReturnContext] = useState<{
    receipt: GoodsReceipt
    line: GoodsReceipt['items'][number]
  } | null>(null)
  const [returnDraft, setReturnDraft] = useState({ quantity: '', reason: '', invoice: '' })
  const [reversePayment, setReversePayment] = useState<SupplierPayment | null>(null)
  const [reverseReason, setReverseReason] = useState('')
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null)
  const [profileTab, setProfileTab] = useState<'overview' | 'purchases' | 'invoices' | 'payments' | 'statements'>('overview')
  const [statement, setStatement] = useState<SupplierStatement | null>(null)
  const [statementError, setStatementError] = useState('')
  const [reportBusy, setReportBusy] = useState('')
  const [reportFormat, setReportFormat] = useState<'csv' | 'xlsx' | 'pdf'>('xlsx')

  useEffect(() => {
    let active = true
    const dateRange = range === 'custom'
      ? { start: customStart, end: customEnd }
      : undefined
    Promise.all([
      api.purchasingOverview(token, range, dateRange),
      api.purchasingSuppliers(token),
      api.supplierCategories(token),
      api.purchasingItems(token),
      api.products(token),
      api.purchaseOrders(token),
      api.goodsReceipts(token),
      api.supplierInvoices(token),
      api.supplierPayments(token),
      api.purchaseReturns(token),
      api.financeAccounts(token),
      api.purchasingSettings(token),
    ])
      .then(([overview, supplierPage, categories, itemPage, products, orderPage, receiptPage, invoicePage, paymentPage, returnPage, accountRows, settingsRow]) => {
        if (!active) return
        setDashboard(overview)
        setSuppliers(supplierPage.results)
        setSupplierCategories(categories)
        setItems(itemPage.results)
        setMenuProducts(products)
        setOrders(orderPage.results)
        setReceipts(receiptPage.results)
        setInvoices(invoicePage.results)
        setPayments(paymentPage.results)
        setReturns(returnPage.results)
        setAccounts(accountRows)
        setSettings(settingsRow)
      })
      .catch((requestError: unknown) => {
        if (active) setError(errorText(requestError, 'Could not load purchasing records.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, refreshKey, range, customStart, customEnd])

  useEffect(() => {
    if (!selectedSupplier || profileTab !== 'statements') return
    let active = true
    api.supplierStatement(token, selectedSupplier.id)
      .then((result) => {
        if (active) setStatement(result)
      })
      .catch((requestError: unknown) => {
        if (active) setStatementError(errorText(requestError, 'Could not load the supplier statement.'))
      })
    return () => {
      active = false
    }
  }, [token, selectedSupplier, profileTab, refreshKey])

  const reload = () => {
    setLoading(true)
    setError('')
    setStatement(null)
    setStatementError('')
    setRefreshKey((value) => value + 1)
  }
  const closeDialog = () => {
    if (!saving) {
      setDialog(null)
      setError('')
    }
  }
  const reportFailure = (requestError: unknown, fallback: string) => {
    setError(errorText(requestError, fallback))
  }

  const openSupplier = (supplier?: Supplier) => {
    setEditingSupplier(supplier ?? null)
    setSupplierDraft(supplier ? {
      name: supplier.name,
      contact_person: supplier.contact_person,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      tin: supplier.tin,
      category_name: supplier.category_name,
      payment_terms: supplier.payment_terms,
      payment_details: supplier.payment_details,
      notes: supplier.notes,
      is_active: supplier.is_active,
      products: supplier.products,
    } : {
      name: '',
      contact_person: '',
      phone: '',
      email: '',
      address: '',
      tin: '',
      category_name: '',
      payment_terms: '',
      payment_details: '',
      notes: '',
      is_active: true,
      products: [],
    })
    setDialog('supplier')
    setError('')
  }

  const saveSupplier = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const categoryName = supplierDraft.category_name.trim()
      let category = supplierCategories.find(
        (row) => row.name.toLowerCase() === categoryName.toLowerCase(),
      )
      if (categoryName && !category) {
        category = await api.createSupplierCategory(token, categoryName)
      }
      await api.savePurchasingSupplier(token, {
        name: supplierDraft.name.trim(),
        contact_person: supplierDraft.contact_person,
        phone: supplierDraft.phone,
        email: supplierDraft.email,
        address: supplierDraft.address,
        tin: supplierDraft.tin,
        category: category?.id ?? null,
        payment_terms: supplierDraft.payment_terms,
        payment_details: supplierDraft.payment_details,
        notes: supplierDraft.notes,
        is_active: supplierDraft.is_active,
        products: supplierDraft.products,
      }, editingSupplier?.id)
      setDialog(null)
      reload()
      notify(editingSupplier ? 'Supplier updated.' : 'Supplier created.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not save supplier details.')
    } finally {
      setSaving(false)
    }
  }

  const openItem = (item?: PurchasingItem) => {
    setEditingItem(item ?? null)
    setItemDraft(item ? {
      name: item.name,
      sku: item.sku ?? '',
      category: item.category,
      item_type: item.item_type,
      unit_of_measure: item.unit_of_measure,
      linked_menu_product: item.linked_menu_product ? String(item.linked_menu_product) : '',
      expense_account: item.expense_account ? String(item.expense_account) : '',
      reorder_level: item.reorder_level,
      is_active: item.is_active,
    } : {
      name: '',
      sku: '',
      category: '',
      item_type: 'stock',
      unit_of_measure: 'each',
      linked_menu_product: '',
      expense_account: '',
      reorder_level: '0',
      is_active: true,
    })
    setDialog('item')
    setError('')
  }

  const saveItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api.savePurchasingItem(token, {
        name: itemDraft.name.trim(),
        sku: itemDraft.sku.trim() || null,
        category: itemDraft.category,
        item_type: itemDraft.item_type,
        unit_of_measure: itemDraft.unit_of_measure,
        linked_menu_product: itemDraft.linked_menu_product ? Number(itemDraft.linked_menu_product) : null,
        expense_account: itemDraft.expense_account ? Number(itemDraft.expense_account) : null,
        reorder_level: itemDraft.reorder_level,
        is_active: itemDraft.is_active,
      }, editingItem?.id)
      setDialog(null)
      reload()
      notify(editingItem ? 'Purchasing item updated.' : 'Purchasing item created.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not save the inventory item.')
    } finally {
      setSaving(false)
    }
  }

  const openOrder = (order?: PurchaseOrder) => {
    setEditingOrder(order ?? null)
    setOrderDraft(order ? {
      supplier: String(order.supplier),
      order_date: order.order_date,
      expected_delivery_date: order.expected_delivery_date ?? '',
      delivery_location: order.delivery_location,
      notes: order.notes,
      items: order.items.map((line) => ({
        item: String(line.item),
        quantity: line.quantity,
        unit_of_measure: line.unit_of_measure,
        unit_price_ugx: line.unit_price_ugx,
        discount_percent: line.discount_percent,
        tax_percent: line.tax_percent,
      })),
    } : {
      supplier: '',
      order_date: today(),
      expected_delivery_date: '',
      delivery_location: '',
      notes: '',
      items: [emptyOrderLine()],
    })
    setDialog('order')
    setError('')
  }

  const saveOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api.savePurchaseOrder(token, {
        supplier: Number(orderDraft.supplier),
        order_date: orderDraft.order_date,
        expected_delivery_date: orderDraft.expected_delivery_date || null,
        delivery_location: orderDraft.delivery_location,
        notes: orderDraft.notes,
        items: orderDraft.items.map((line) => ({
          item: Number(line.item),
          quantity: line.quantity,
          unit_of_measure: line.unit_of_measure,
          unit_price_ugx: line.unit_price_ugx,
          discount_percent: line.discount_percent || '0',
          tax_percent: line.tax_percent || '0',
        })),
      }, editingOrder?.id)
      setDialog(null)
      reload()
      notify(editingOrder ? 'Purchase order updated.' : 'Purchase order saved as draft.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not save the purchase order.')
    } finally {
      setSaving(false)
    }
  }

  const startReceiving = (order: PurchaseOrder) => {
    setReceivingOrder(order)
    setUnconfirmedReceiptId(null)
    setReceiptDraft({
      received_date: today(),
      delivery_notes: '',
      items: order.items
        .filter((line) => Number(line.quantity) > Number(line.received_quantity))
        .map((line) => ({
          purchase_order_line: line.id,
          item_name: line.item_name,
          quantity_ordered: line.quantity,
          quantity_remaining: String(Number(line.quantity) - Number(line.received_quantity)),
          quantity_received: String(Number(line.quantity) - Number(line.received_quantity)),
          quantity_rejected: '0',
          unit_cost_ugx: line.unit_price_ugx,
          batch_number: '',
          expiry_date: '',
        })),
    })
    setDialog('receive')
    setError('')
  }

  const confirmReceipt = async (receiptId: number) => {
    setSaving(true)
    setError('')
    try {
      await api.confirmGoodsReceipt(token, receiptId)
      setUnconfirmedReceiptId(null)
      setDialog(null)
      reload()
      notify('Goods received and stock updated.')
    } catch (requestError) {
      setUnconfirmedReceiptId(receiptId)
      reportFailure(requestError, 'Receipt was saved as a draft but could not be confirmed.')
    } finally {
      setSaving(false)
    }
  }

  const saveReceipt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!receivingOrder) return
    setSaving(true)
    setError('')
    try {
      const receipt = await api.createGoodsReceipt(token, {
        purchase_order: receivingOrder.id,
        received_date: receiptDraft.received_date,
        delivery_notes: receiptDraft.delivery_notes,
        items: receiptDraft.items.map((line) => ({
          purchase_order_line: line.purchase_order_line,
          quantity_received: line.quantity_received,
          quantity_rejected: line.quantity_rejected || '0',
          unit_cost_ugx: line.unit_cost_ugx,
          batch_number: line.batch_number,
          expiry_date: line.expiry_date || null,
        })),
      })
      await confirmReceipt(receipt.id)
    } catch (requestError) {
      reportFailure(requestError, 'Could not record this delivery.')
    } finally {
      setSaving(false)
    }
  }

  const openInvoice = (
    supplierId?: number,
    order?: PurchaseOrder,
    invoice?: SupplierInvoice,
  ) => {
    setEditingInvoice(invoice ?? null)
    setInvoiceDraft({
      supplier: invoice
        ? String(invoice.supplier)
        : supplierId ? String(supplierId) : order ? String(order.supplier) : '',
      purchase_order: invoice?.purchase_order
        ? String(invoice.purchase_order)
        : order ? String(order.id) : '',
      goods_receipts: invoice?.goods_receipts ?? (order
        ? receipts.filter((receipt) => receipt.purchase_order === order.id && receipt.status === 'confirmed').map((receipt) => receipt.id)
        : []),
      supplier_invoice_number: invoice?.supplier_invoice_number ?? '',
      invoice_date: invoice?.invoice_date ?? today(),
      due_date: invoice?.due_date ?? '',
      notes: invoice?.notes ?? '',
      items: invoice
        ? invoice.items.map((line) => ({
          item: line.item ? String(line.item) : '',
          description: line.description,
          quantity: line.quantity,
          unit_of_measure: line.unit_of_measure,
          unit_price_ugx: line.unit_price_ugx,
          discount_percent: line.discount_percent,
          tax_percent: line.tax_percent,
        }))
        : order
        ? order.items.map((line) => ({
          ...emptyInvoiceLine(),
          item: String(line.item),
          description: line.description || line.item_name,
          quantity: line.received_quantity !== '0' ? line.received_quantity : line.quantity,
          unit_of_measure: line.unit_of_measure,
          unit_price_ugx: line.unit_price_ugx,
          discount_percent: line.discount_percent,
          tax_percent: line.tax_percent,
        }))
        : [emptyInvoiceLine()],
    })
    setInvoiceAttachment(null)
    setDialog('invoice')
    setError('')
  }

  const saveInvoice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const invoice = await api.saveSupplierInvoice(token, {
        supplier: Number(invoiceDraft.supplier),
        supplier_invoice_number: invoiceDraft.supplier_invoice_number.trim(),
        purchase_order: invoiceDraft.purchase_order ? Number(invoiceDraft.purchase_order) : null,
        goods_receipts: invoiceDraft.goods_receipts,
        invoice_date: invoiceDraft.invoice_date,
        due_date: invoiceDraft.due_date || null,
        notes: invoiceDraft.notes,
        items: invoiceDraft.items.map((line) => ({
          item: line.item ? Number(line.item) : null,
          description: line.description.trim(),
          quantity: line.quantity,
          unit_of_measure: line.unit_of_measure,
          unit_price_ugx: line.unit_price_ugx,
          discount_percent: line.discount_percent || '0',
          tax_percent: line.tax_percent || '0',
        })),
      }, editingInvoice?.id)
      if (invoiceAttachment) {
        try {
          await api.uploadSupplierInvoiceAttachment(token, invoice.id, invoiceAttachment)
        } catch (attachmentError) {
          setDialog(null)
          reload()
          notify(`Invoice ${invoice.supplier_invoice_number} was saved, but its attachment failed: ${errorText(attachmentError, 'upload failed')}`)
          return
        }
      }
      setDialog(null)
      reload()
      notify(editingInvoice ? 'Supplier invoice draft updated.' : 'Supplier invoice saved as draft.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not save the supplier invoice.')
    } finally {
      setSaving(false)
    }
  }

  const openPayment = (supplierId?: number, invoice?: SupplierInvoice) => {
    const supplier = supplierId ?? invoice?.supplier ?? ''
    const firstInvoice = invoice
      ?? invoices.find((row) => row.supplier === Number(supplier) && Number(row.outstanding_ugx) > 0)
    setPaymentDraft({
      supplier: supplier ? String(supplier) : '',
      payment_date: today(),
      method: 'cash',
      payment_account: settings ? String(settings.cash_account) : '',
      transaction_reference: '',
      notes: '',
      allocations: firstInvoice
        ? [{ invoice: String(firstInvoice.id), amount_ugx: firstInvoice.outstanding_ugx }]
        : [{ invoice: '', amount_ugx: '' }],
    })
    setDialog('payment')
    setError('')
  }

  const savePayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const allocations = paymentDraft.allocations.filter((row) => row.invoice && row.amount_ugx)
      const total = allocations.reduce((sum, row) => sum + Number(row.amount_ugx), 0)
      await api.createSupplierPayment(token, {
        supplier: Number(paymentDraft.supplier),
        payment_date: paymentDraft.payment_date,
        amount_ugx: total.toFixed(2),
        method: paymentDraft.method,
        transaction_reference: paymentDraft.transaction_reference,
        payment_account: Number(paymentDraft.payment_account),
        notes: paymentDraft.notes,
        allocations: allocations.map((row) => ({
          invoice: Number(row.invoice),
          amount_ugx: row.amount_ugx,
        })),
      })
      setDialog(null)
      reload()
      notify('Supplier payment recorded.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not record this supplier payment.')
    } finally {
      setSaving(false)
    }
  }

  const printPaymentReceipt = (payment: SupplierPayment) => {
    const popup = window.open('', '_blank')
    if (!popup) {
      setError('Allow pop-ups to print or save this payment receipt.')
      return
    }
    popup.opener = null
    const allocations = payment.allocations.map((row) =>
      `<tr><td>${escapeHtml(row.invoice_number)}</td><td>${escapeHtml(amount(row.amount_ugx))}</td></tr>`,
    ).join('')
    popup.document.write(`<!doctype html><html><head><title>${escapeHtml(payment.number)}</title>
      <style>body{font:14px Arial,sans-serif;max-width:700px;margin:40px auto;color:#183d2d}
      h1{font-size:22px}table{width:100%;border-collapse:collapse;margin:22px 0}
      th,td{text-align:left;padding:10px;border-bottom:1px solid #ddd} .total{font-weight:bold}
      @media print{body{margin:12mm}}</style></head><body>
      <h1>Supplier payment receipt</h1><p>Receipt: ${escapeHtml(payment.number)}</p>
      <p>Supplier: ${escapeHtml(payment.supplier_name)}</p><p>Date: ${escapeHtml(showDate(payment.payment_date))}</p>
      <table><thead><tr><th>Invoice</th><th>Amount</th></tr></thead><tbody>${allocations}</tbody>
      <tfoot><tr class="total"><td>Total paid</td><td>${escapeHtml(amount(payment.amount_ugx))}</td></tr></tfoot></table>
      <p>Method: ${escapeHtml(payment.method.replaceAll('_', ' '))}</p>
      <p>Reference: ${escapeHtml(payment.transaction_reference || '—')}</p>
      <script>window.onload=()=>window.print()</script></body></html>`)
    popup.document.close()
  }

  const downloadAttachment = async (invoice: SupplierInvoice) => {
    try {
      const blob = await api.downloadSupplierInvoiceAttachment(token, invoice.id)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = invoice.attachment?.split('/').pop() || `${invoice.supplier_invoice_number}.pdf`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      reportFailure(requestError, 'Could not download the supplier invoice attachment.')
    }
  }

  const runOrderAction = async (
    order: PurchaseOrder,
    action: 'submit' | 'approve' | 'mark-ordered' | 'cancel',
    decision?: 'approved' | 'rejected',
  ) => {
    setSaving(true)
    setError('')
    try {
      await api.purchaseOrderAction(
        token,
        order.id,
        action,
        decision ? { decision } : {},
      )
      reload()
      notify(action === 'approve' ? `Purchase order ${decision}.` : `Purchase order ${action.replace('-', ' ')}.`)
    } catch (requestError) {
      reportFailure(requestError, `Could not ${action} this purchase order.`)
    } finally {
      setSaving(false)
    }
  }

  const runInvoiceAction = async (invoice: SupplierInvoice, action: 'post' | 'cancel') => {
    setSaving(true)
    setError('')
    try {
      await api.supplierInvoiceAction(token, invoice.id, action)
      reload()
      notify(action === 'post' ? 'Supplier invoice posted to accounts payable.' : 'Draft invoice cancelled.')
    } catch (requestError) {
      reportFailure(requestError, `Could not ${action} this invoice.`)
    } finally {
      setSaving(false)
    }
  }

  const saveReturn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!returnContext) return
    setSaving(true)
    setError('')
    try {
      const purchaseOrder = orders.find(
        (order) => order.id === returnContext.receipt.purchase_order,
      )
      if (!purchaseOrder) throw new Error('The purchase order for this receipt is unavailable.')
      const created = await api.createPurchaseReturn(token, {
        supplier: purchaseOrder.supplier,
        purchase_order: purchaseOrder.id,
        return_date: today(),
        reason: returnDraft.reason,
        invoice: returnDraft.invoice ? Number(returnDraft.invoice) : null,
        items: [{
          goods_receipt_line: returnContext.line.id,
          quantity: returnDraft.quantity,
        }],
      })
      await api.postPurchaseReturn(token, created.id)
      setDialog(null)
      reload()
      notify('Purchase return posted and stock reduced.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not post this purchase return.')
    } finally {
      setSaving(false)
    }
  }

  const reversePaymentAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!reversePayment) return
    setSaving(true)
    setError('')
    try {
      await api.reverseSupplierPayment(token, reversePayment.id, reverseReason)
      setDialog(null)
      setReversePayment(null)
      setReverseReason('')
      reload()
      notify('Supplier payment reversed with an accounting entry.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not reverse this payment.')
    } finally {
      setSaving(false)
    }
  }

  const exportReport = async (type: string) => {
    setReportBusy(`${type}-${reportFormat}`)
    setError('')
    try {
      const blob = await api.downloadPurchasingReport(token, type, {
        range,
        ...(range === 'custom' ? { start: customStart, end: customEnd } : {}),
      }, reportFormat)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      const reportStart = range === 'custom' ? customStart : dashboard?.range.start ?? today()
      const reportEnd = range === 'custom' ? customEnd : dashboard?.range.end ?? today()
      anchor.download = `purchasing-${type}-${reportStart}-${reportEnd}.${reportFormat}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      reportFailure(requestError, 'Could not export this report.')
    } finally {
      setReportBusy('')
    }
  }

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!settings) return
    setSaving(true)
    setError('')
    try {
      const updated = await api.savePurchasingSettings(token, settings)
      setSettings(updated)
      notify('Purchasing approvals and account mappings updated.')
    } catch (requestError) {
      reportFailure(requestError, 'Could not update purchasing settings.')
    } finally {
      setSaving(false)
    }
  }

  const searchFilteredSuppliers = useMemo(() => suppliers.filter((supplier) =>
    `${supplier.name} ${supplier.contact_person} ${supplier.phone} ${supplier.email}`
      .toLowerCase().includes(search.toLowerCase()),
  ), [suppliers, search])

  const searchFilteredOrders = useMemo(() => orders.filter((order) =>
    `${order.number} ${order.supplier_name} ${order.status}`
      .toLowerCase().includes(search.toLowerCase()),
  ), [orders, search])

  const searchFilteredInvoices = useMemo(() => invoices.filter((invoice) =>
    `${invoice.supplier_invoice_number} ${invoice.supplier_name} ${invoice.effective_status}`
      .toLowerCase().includes(search.toLowerCase()),
  ), [invoices, search])

  const availableInvoices = invoices.filter((invoice) =>
    invoice.supplier === Number(paymentDraft.supplier)
    && Number(invoice.outstanding_ugx) > 0
    && ['unpaid', 'partially_paid', 'overdue'].includes(invoice.effective_status),
  )

  const dashboardMetrics = dashboard?.metrics
  const maxTrend = Math.max(
    1,
    ...(dashboard?.monthly_trend.map((row) => Number(row.total)) ?? []),
  )

  return (
    <div className="purchases-page">
      <PageHeading
        eyebrow="PROCUREMENT & FINANCE"
        title="Purchases & Suppliers"
        description="Manage suppliers, purchase orders, stock receiving, invoices and supplier payments."
        action={
          <div className="purchases-heading-actions">
            <button type="button" className="button button-outline" onClick={() => openSupplier()}>
              <Building2 size={16} /> Add supplier
            </button>
            <button type="button" className="button button-primary" onClick={() => openOrder()}>
              <Plus size={17} /> Add purchase
            </button>
          </div>
        }
      />

      <nav className="purchases-tabs" aria-label="Purchases and suppliers sections">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`purchases-tab${activeTab === id ? ' is-active' : ''}`}
            onClick={() => {
              setActiveTab(id)
              setSearch('')
            }}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>

      {error && <ErrorState message={error} retry={reload} />}
      {loading ? (
        <LoadingState label="Loading purchasing records…" />
      ) : (
        <>
          {activeTab !== 'overview' && (
            <div className="purchases-toolbar">
              <label className="search-form">
                <Search size={16} />
                <input
                  aria-label="Search purchases and suppliers"
                  placeholder="Search records"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <span>{activeTab === 'suppliers' ? suppliers.length : activeTab === 'purchase-orders' ? orders.length : 'Live records'}</span>
            </div>
          )}

          {activeTab === 'overview' && dashboard && (
            <section className="purchases-overview">
              <div className="purchases-date-filter">
                <div>
                  <span className="eyebrow">PURCHASE ACTIVITY</span>
                  <h2>Overview</h2>
                </div>
                <div className="purchases-date-controls">
                  <label className="purchases-overview-filter">
                    <span>Filter by date</span>
                    <select value={range} onChange={(event) => {
                      setLoading(true)
                      setError('')
                      setRange(event.target.value)
                    }} aria-label="Overview date range">
                      <option value="today">Today</option>
                      <option value="week">This week</option>
                      <option value="month">This month</option>
                      <option value="year">This year</option>
                      <option value="custom">Custom range</option>
                    </select>
                  </label>
                  {range === 'custom' && (
                    <>
                      <input type="date" value={customStart} onChange={(event) => {
                        setLoading(true)
                        setError('')
                        setCustomStart(event.target.value)
                      }} aria-label="Start date" />
                      <input type="date" value={customEnd} onChange={(event) => {
                        setLoading(true)
                        setError('')
                        setCustomEnd(event.target.value)
                      }} aria-label="End date" />
                    </>
                  )}
                </div>
              </div>
              <div className="purchases-metric-grid">
                <MetricCard label="Total purchases" value={amount(dashboardMetrics?.total_purchases_ugx)} icon={<ShoppingCart size={18} />} />
                <MetricCard label="Pending orders" value={String(dashboardMetrics?.pending_purchase_orders ?? 0)} icon={<ClipboardList size={18} />} />
                <MetricCard label="Outstanding balances" value={amount(dashboardMetrics?.outstanding_supplier_balances_ugx)} icon={<Wallet size={18} />} />
                <MetricCard label="Active suppliers" value={String(dashboardMetrics?.active_suppliers ?? 0)} icon={<Building2 size={18} />} />
                <MetricCard label="Awaiting delivery" value={String(dashboardMetrics?.orders_awaiting_delivery ?? 0)} icon={<Truck size={18} />} />
                <MetricCard label="Unpaid invoices" value={String(dashboardMetrics?.unpaid_supplier_invoices ?? 0)} icon={<FileText size={18} />} />
                <MetricCard label="Payments this month" value={amount(dashboardMetrics?.payments_this_month_ugx)} icon={<Wallet size={18} />} />
                <MetricCard label="Total paid in range" value={amount(dashboardMetrics?.total_spent_ugx)} icon={<Check size={18} />} />
              </div>
              <div className="purchases-overview-grid">
                <section className="panel purchases-chart-panel">
                  <div className="purchases-section-heading">
                    <div><span className="eyebrow">INVOICE VALUE</span><h3>Monthly purchase trend</h3></div>
                    <strong>{amount(dashboardMetrics?.total_purchases_ugx)}</strong>
                  </div>
                  <div className="purchases-chart" aria-label="Monthly purchases chart">
                    {dashboard.monthly_trend.map((row) => (
                      <div className="purchases-chart-column" key={row.month}>
                        <span title={amount(row.total)}>{amount(row.total)}</span>
                        <div style={{ height: `${Math.max(4, Number(row.total) / maxTrend * 100)}%` }} />
                        <small>{new Date(row.month).toLocaleDateString(undefined, { month: 'short' })}</small>
                      </div>
                    ))}
                    {!dashboard.monthly_trend.length && <p className="empty-inline">No purchase activity in the last 12 months.</p>}
                  </div>
                </section>
                <section className="panel purchases-report-panel">
                  <div className="purchases-section-heading">
                    <div><span className="eyebrow">EXPORTS</span><h3>Purchasing reports</h3></div>
                    <label className="purchases-format-select">
                      <span className="sr-only">Report format</span>
                      <select value={reportFormat} onChange={(event) => {
                        const value = event.target.value
                        if (value === 'csv' || value === 'xlsx' || value === 'pdf') {
                          setReportFormat(value)
                        }
                      }}>
                        <option value="xlsx">Excel workbook</option>
                        <option value="pdf">PDF</option>
                        <option value="csv">CSV</option>
                      </select>
                    </label>
                  </div>
                  <p>Download the selected purchasing report for the current date range.</p>
                  <div className="purchases-report-buttons">
                    {[
                      ['purchase_summary', 'Purchase summary'],
                      ['supplier_balances', 'Supplier balances'],
                      ['payments', 'Supplier payments'],
                      ['goods_received', 'Goods received'],
                      ['returns', 'Purchase returns'],
                      ['price_comparison', 'Price comparison'],
                      ['product_spend', 'Product spend'],
                      ['monthly_spend', 'Monthly spend'],
                      ['unpaid_invoices', 'Unpaid invoices'],
                      ['overdue_invoices', 'Overdue invoices'],
                      ['supplier_performance', 'Supplier performance'],
                    ].map(([type, label]) => (
                      <button
                        key={type}
                        type="button"
                        className="button button-outline button-small"
                        disabled={Boolean(reportBusy)}
                        onClick={() => void exportReport(type)}
                      >
                        <ArrowDownToLine size={14} />
                        {reportBusy === `${type}-${reportFormat}` ? 'Preparing…' : label}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
              <div className="purchases-overview-grid">
                <section className="panel">
                  <div className="purchases-section-heading"><div><span className="eyebrow">RECENT</span><h3>Recent purchases</h3></div></div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>Supplier invoice</th><th>Supplier</th><th>Date</th><th>Total</th></tr></thead>
                      <tbody>{dashboard.recent_purchases.map((invoice) => (
                        <tr key={invoice.id}>
                          <td>{invoice.supplier_invoice_number}</td><td>{invoice.supplier_name}</td>
                          <td>{showDate(invoice.invoice_date)}</td><td>{amount(invoice.total_ugx)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                    {!dashboard.recent_purchases.length && <p className="empty-inline">No purchases recorded.</p>}
                  </div>
                </section>
                <section className="panel">
                  <div className="purchases-section-heading"><div><span className="eyebrow">TO REVIEW</span><h3>Outstanding invoices</h3></div></div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>Invoice</th><th>Supplier</th><th>Due</th><th>Balance</th></tr></thead>
                      <tbody>{dashboard.outstanding_invoices.map((invoice) => (
                        <tr key={invoice.id}>
                          <td>{invoice.supplier_invoice_number}</td><td>{invoice.supplier_name}</td>
                          <td>{showDate(invoice.due_date)}</td><td>{amount(invoice.outstanding_ugx)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                    {!dashboard.outstanding_invoices.length && <p className="empty-inline">No outstanding invoices.</p>}
                  </div>
                </section>
              </div>
              <PurchasingSettingsForm
                settings={settings}
                accounts={accounts}
                saving={saving}
                onSave={saveSettings}
                onChange={setSettings}
              />
            </section>
          )}

          {activeTab === 'purchase-orders' && (
            <section className="panel">
              <div className="purchases-section-heading">
                <div><span className="eyebrow">ORDER TRACKING</span><h2>Purchase orders</h2></div>
                <button type="button" className="button button-outline button-small" onClick={() => openItem()}>
                  <PackagePlus size={15} /> Add stock item
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table purchases-table">
                  <thead><tr><th>PO number</th><th>Supplier</th><th>Order date</th><th>Expected</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>{searchFilteredOrders.map((order) => (
                    <tr key={order.id}>
                      <td><button className="purchases-link" onClick={() => openOrder(order)}>{order.number}</button></td>
                      <td>{order.supplier_name}</td><td>{showDate(order.order_date)}</td>
                      <td>{showDate(order.expected_delivery_date)}</td><td>{amount(order.total_amount_ugx)}</td>
                      <td><StatusBadge status={order.status} /></td>
                      <td><div className="purchases-row-actions">
                        {order.status === 'draft' || order.status === 'rejected' ? (
                          <>
                            <button className="text-button" onClick={() => openOrder(order)}>Edit</button>
                            <button className="text-button" disabled={saving} onClick={() => void runOrderAction(order, 'submit')}>Submit</button>
                          </>
                        ) : null}
                        {order.status === 'pending_approval' && (
                          <>
                            <button className="text-button" disabled={saving} onClick={() => void runOrderAction(order, 'approve', 'approved')}>Approve</button>
                            <button className="text-button purchases-danger-text" disabled={saving} onClick={() => void runOrderAction(order, 'approve', 'rejected')}>Reject</button>
                          </>
                        )}
                        {order.status === 'approved' && <button className="text-button" disabled={saving} onClick={() => void runOrderAction(order, 'mark-ordered')}>Mark ordered</button>}
                        {['ordered', 'partially_received'].includes(order.status) && <button className="text-button" onClick={() => startReceiving(order)}>Receive</button>}
                        {['draft', 'pending_approval', 'approved', 'ordered', 'partially_received'].includes(order.status) && (
                          <button className="text-button purchases-danger-text" disabled={saving} onClick={() => void runOrderAction(order, 'cancel')}>Cancel</button>
                        )}
                        <button className="text-button" onClick={() => openInvoice(undefined, order)}>Invoice</button>
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
                {!searchFilteredOrders.length && <EmptyState title="No purchase orders" description="Create a purchase order to start tracking supplier deliveries." />}
              </div>
            </section>
          )}

          {activeTab === 'goods-received' && (
            <>
              <section className="panel">
                <div className="purchases-section-heading">
                  <div><span className="eyebrow">INVENTORY INTAKE</span><h2>Goods received</h2></div>
                  <button type="button" className="button button-outline button-small" onClick={() => setActiveTab('purchase-orders')}>
                    <ShoppingCart size={15} /> View orders
                  </button>
                </div>
                <div className="table-wrap">
                  <table className="data-table purchases-table">
                    <thead><tr><th>Receipt</th><th>Purchase order</th><th>Supplier</th><th>Date</th><th>Items</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>{receipts.map((receipt) => (
                      <tr key={receipt.id}>
                        <td>{receipt.number}</td><td>{receipt.purchase_order_number}</td><td>{receipt.supplier_name}</td>
                        <td>{showDate(receipt.received_date)}</td><td>{receipt.items.length} lines</td>
                        <td><StatusBadge status={receipt.status} /></td>
                        <td><div className="purchases-row-actions">
                          {receipt.status === 'draft' && <button className="text-button" disabled={saving} onClick={() => void confirmReceipt(receipt.id)}>Confirm stock</button>}
                          {receipt.status === 'confirmed' && receipt.items.map((line) => (
                            Number(line.quantity_received) > Number(line.quantity_rejected) && (
                              <button key={line.id} className="text-button purchases-danger-text" onClick={() => {
                                setReturnContext({ receipt, line })
                                setReturnDraft({ quantity: String(Number(line.quantity_received) - Number(line.quantity_rejected)), reason: '', invoice: '' })
                                setDialog('return')
                              }}>Return {line.item_name}</button>
                            )
                          ))}
                        </div></td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {!receipts.length && <EmptyState title="No goods received" description="Record and confirm deliveries from ordered purchase orders." />}
                </div>
              </section>
              <section className="panel purchases-subpanel">
                <div className="purchases-section-heading"><div><span className="eyebrow">SUPPLIER RETURNS</span><h2>Purchase returns</h2></div></div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Return</th><th>Supplier</th><th>PO</th><th>Date</th><th>Status</th></tr></thead>
                    <tbody>{returns.map((row) => (
                      <tr key={row.id}>
                        <td>{row.number}</td><td>{row.supplier_name}</td>
                        <td>{row.purchase_order_number}</td><td>{showDate(row.return_date)}</td>
                        <td><StatusBadge status={row.status} /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {!returns.length && <p className="empty-inline">No supplier returns recorded.</p>}
                </div>
              </section>
              <section className="panel purchases-subpanel">
                <div className="purchases-section-heading"><div><span className="eyebrow">STOCK ON HAND</span><h2>Inventory items</h2></div></div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead><tr><th>Item</th><th>SKU</th><th>Type</th><th>On hand</th><th>Average cost</th><th>Reorder point</th></tr></thead>
                    <tbody>{items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.name}</td><td>{item.sku || '—'}</td>
                        <td>{item.item_type === 'stock' ? 'Stock' : 'Service'}</td>
                        <td>{item.item_type === 'stock' ? `${formatNumber(item.quantity_on_hand)} ${item.unit_of_measure}` : '—'}</td>
                        <td>{amount(item.average_unit_cost_ugx)}</td>
                        <td>{formatNumber(item.reorder_level)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {activeTab === 'supplier-invoices' && (
            <section className="panel">
              <div className="purchases-section-heading">
                <div><span className="eyebrow">ACCOUNTS PAYABLE</span><h2>Supplier invoices</h2></div>
                <button type="button" className="button button-primary button-small" onClick={() => openInvoice()}>
                  <Plus size={15} /> Record invoice
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table purchases-table">
                  <thead><tr><th>Invoice</th><th>Supplier</th><th>PO</th><th>Invoice date</th><th>Due date</th><th>Total</th><th>Balance</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>{searchFilteredInvoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.supplier_invoice_number}</td><td>{invoice.supplier_name}</td>
                      <td>{invoice.purchase_order_number || '—'}</td><td>{showDate(invoice.invoice_date)}</td>
                      <td>{showDate(invoice.due_date)}</td><td>{amount(invoice.total_ugx)}</td>
                      <td>{amount(invoice.outstanding_ugx)}</td><td><StatusBadge status={invoice.effective_status} /></td>
                      <td><div className="purchases-row-actions">
                        {invoice.status === 'draft' && <button className="text-button" disabled={saving} onClick={() => void runInvoiceAction(invoice, 'post')}>Post</button>}
                        {invoice.status === 'draft' && <button className="text-button" onClick={() => openInvoice(invoice.supplier, undefined, invoice)}>Edit</button>}
                        {Number(invoice.outstanding_ugx) > 0 && invoice.status !== 'draft' && <button className="text-button" onClick={() => openPayment(invoice.supplier, invoice)}>Pay</button>}
                        {invoice.attachment && <button className="text-button" onClick={() => void downloadAttachment(invoice)}>Download</button>}
                        {invoice.status === 'draft' && <button className="text-button purchases-danger-text" onClick={() => void runInvoiceAction(invoice, 'cancel')}>Cancel</button>}
                        <label className="text-button purchases-file-action">
                          Attach
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            aria-label={`Attach file to ${invoice.supplier_invoice_number}`}
                            onChange={(event) => {
                              const file = event.currentTarget.files?.[0]
                              if (file) {
                                api.uploadSupplierInvoiceAttachment(token, invoice.id, file)
                                  .then(() => { reload(); notify('Invoice attachment uploaded.') })
                                  .catch((requestError: unknown) => reportFailure(requestError, 'Could not upload invoice attachment.'))
                              }
                              event.currentTarget.value = ''
                            }}
                          />
                        </label>
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
                {!searchFilteredInvoices.length && <EmptyState title="No supplier invoices" description="Record an invoice from a supplier and post it to accounts payable." />}
              </div>
            </section>
          )}

          {activeTab === 'suppliers' && (
            <section className="panel">
              <div className="purchases-section-heading">
                <div><span className="eyebrow">SUPPLIER DIRECTORY</span><h2>Suppliers</h2></div>
                <button type="button" className="button button-primary button-small" onClick={() => openSupplier()}>
                  <Plus size={15} /> Add supplier
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table purchases-table">
                  <thead><tr><th>Supplier</th><th>Contact</th><th>Category</th><th>Phone</th><th>Outstanding</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>{searchFilteredSuppliers.map((supplier) => (
                    <tr key={supplier.id}>
                      <td><button className="purchases-link" onClick={() => {
                        setSelectedSupplier(supplier)
                        setProfileTab('overview')
                        setDialog('profile')
                      }}>{supplier.name}</button></td>
                      <td>{supplier.contact_person || '—'}</td><td>{supplier.category_name || '—'}</td>
                      <td>{supplier.phone || '—'}</td><td>{amount(supplier.outstanding_balance_ugx)}</td>
                      <td><StatusBadge status={supplier.is_active ? 'active' : 'inactive'} /></td>
                      <td><div className="purchases-row-actions">
                        <button className="text-button" onClick={() => openSupplier(supplier)}>Edit</button>
                        <button className="text-button" onClick={() => openPayment(supplier.id)}>Pay</button>
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
                {!searchFilteredSuppliers.length && <EmptyState title="No suppliers found" description="Register a supplier to start managing purchases and invoices." />}
              </div>
            </section>
          )}

          {activeTab === 'supplier-payments' && (
            <section className="panel">
              <div className="purchases-section-heading">
                <div><span className="eyebrow">CASH & BANK</span><h2>Supplier payments</h2></div>
                <button type="button" className="button button-primary button-small" onClick={() => openPayment()}>
                  <Plus size={15} /> Record payment
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table purchases-table">
                  <thead><tr><th>Receipt</th><th>Supplier</th><th>Date</th><th>Method</th><th>Amount</th><th>Reference</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>{payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{payment.number}</td><td>{payment.supplier_name}</td><td>{showDate(payment.payment_date)}</td>
                      <td>{payment.method.replaceAll('_', ' ')}</td><td>{amount(payment.amount_ugx)}</td>
                      <td>{payment.transaction_reference || '—'}</td>
                      <td><StatusBadge status={payment.reversed_at ? 'reversed' : 'posted'} /></td>
                      <td><div className="purchases-row-actions">
                        <button className="text-button" onClick={() => printPaymentReceipt(payment)}><Printer size={14} /> Print / PDF</button>
                        {!payment.reversed_at && <button className="text-button purchases-danger-text" onClick={() => {
                          setReversePayment(payment)
                          setReverseReason('')
                          setDialog('reverse')
                        }}><RotateCcw size={14} /> Reverse</button>}
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
                {!payments.length && <EmptyState title="No supplier payments" description="Payments will appear here with their invoice allocations and accounting references." />}
              </div>
            </section>
          )}
        </>
      )}

      {dialog === 'supplier' && (
        <Modal
          title={editingSupplier ? 'Edit supplier' : 'Add supplier'}
          subtitle="Supplier details are shared across purchase orders, invoices and statements."
          onClose={closeDialog}
        >
          <form className="editor-form" onSubmit={(event) => void saveSupplier(event)}>
            <div className="form-grid">
              <FormField label="Supplier or business name"><input required maxLength={160} value={supplierDraft.name} onChange={(event) => setSupplierDraft({ ...supplierDraft, name: event.target.value })} /></FormField>
              <FormField label="Contact person"><input value={supplierDraft.contact_person} onChange={(event) => setSupplierDraft({ ...supplierDraft, contact_person: event.target.value })} /></FormField>
              <FormField label="Phone"><input value={supplierDraft.phone} onChange={(event) => setSupplierDraft({ ...supplierDraft, phone: event.target.value })} /></FormField>
              <FormField label="Email"><input type="email" value={supplierDraft.email} onChange={(event) => setSupplierDraft({ ...supplierDraft, email: event.target.value })} /></FormField>
              <FormField label="TIN"><input value={supplierDraft.tin} onChange={(event) => setSupplierDraft({ ...supplierDraft, tin: event.target.value })} /></FormField>
              <FormField label="Supplier category">
                <input list="supplier-category-options" value={supplierDraft.category_name} onChange={(event) => setSupplierDraft({ ...supplierDraft, category_name: event.target.value })} placeholder="e.g. Food & beverage" />
                <datalist id="supplier-category-options">{supplierCategories.map((category) => <option key={category.id} value={category.name} />)}</datalist>
              </FormField>
              <FormField label="Payment terms"><input value={supplierDraft.payment_terms} onChange={(event) => setSupplierDraft({ ...supplierDraft, payment_terms: event.target.value })} placeholder="e.g. Net 14 days" /></FormField>
              <FormField label="Payment details"><input value={supplierDraft.payment_details} onChange={(event) => setSupplierDraft({ ...supplierDraft, payment_details: event.target.value })} /></FormField>
            </div>
            <FormField label="Physical address"><textarea rows={2} value={supplierDraft.address} onChange={(event) => setSupplierDraft({ ...supplierDraft, address: event.target.value })} /></FormField>
            <FormField label="Products supplied">
              <select multiple value={supplierDraft.products.map(String)} onChange={(event) => setSupplierDraft({ ...supplierDraft, products: Array.from(event.currentTarget.selectedOptions, (option) => Number(option.value)) })}>
                {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </FormField>
            <FormField label="Notes"><textarea rows={2} value={supplierDraft.notes} onChange={(event) => setSupplierDraft({ ...supplierDraft, notes: event.target.value })} /></FormField>
            <label className="toggle-row"><input type="checkbox" checked={supplierDraft.is_active} onChange={(event) => setSupplierDraft({ ...supplierDraft, is_active: event.target.checked })} /> Active supplier</label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel={editingSupplier ? 'Save supplier' : 'Create supplier'} />
          </form>
        </Modal>
      )}

      {dialog === 'item' && (
        <Modal title={editingItem ? 'Edit purchasing item' : 'Add inventory item'} subtitle="Stock items update inventory only after a goods receipt is confirmed. Services never affect stock." onClose={closeDialog}>
          <form className="editor-form" onSubmit={(event) => void saveItem(event)}>
            <div className="form-grid">
              <FormField label="Item name"><input required value={itemDraft.name} onChange={(event) => setItemDraft({ ...itemDraft, name: event.target.value })} /></FormField>
              <div className="form-field auto-sku-note">
                <span>SKU</span>
                <strong>{editingItem ? itemDraft.sku || 'No SKU assigned' : 'Generated automatically'}</strong>
                <small>{editingItem ? 'Existing SKU is managed automatically.' : 'A unique code will be assigned when saved.'}</small>
              </div>
              <FormField label="Category"><input value={itemDraft.category} onChange={(event) => setItemDraft({ ...itemDraft, category: event.target.value })} /></FormField>
              <FormField label="Item type"><select value={itemDraft.item_type} onChange={(event) => setItemDraft({ ...itemDraft, item_type: event.target.value as 'stock' | 'service' })}><option value="stock">Inventory item</option><option value="service">Non-stock service</option></select></FormField>
              <FormField label="Unit of measure"><input required value={itemDraft.unit_of_measure} onChange={(event) => setItemDraft({ ...itemDraft, unit_of_measure: event.target.value })} placeholder="kg, litre, box…" /></FormField>
              <FormField label="Reorder level"><input type="number" min="0" step="0.001" value={itemDraft.reorder_level} onChange={(event) => setItemDraft({ ...itemDraft, reorder_level: event.target.value })} /></FormField>
              <FormField label="Linked menu product (optional)">
                <select value={itemDraft.linked_menu_product} onChange={(event) => setItemDraft({ ...itemDraft, linked_menu_product: event.target.value })}>
                  <option value="">Not linked</option>
                  {menuProducts.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select>
              </FormField>
              <FormField label="Service expense account (optional)">
                <select value={itemDraft.expense_account} onChange={(event) => setItemDraft({ ...itemDraft, expense_account: event.target.value })}>
                  <option value="">Default operating expense</option>
                  {accounts.filter((account) => account.account_type === 'expense').map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
                </select>
              </FormField>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel={editingItem ? 'Save item' : 'Create item'} />
          </form>
        </Modal>
      )}

      {dialog === 'order' && (
        <Modal className="purchases-form-modal" title={editingOrder ? `Edit ${editingOrder.number}` : 'Create purchase order'} subtitle="Draft orders do not change stock or post accounting entries." onClose={closeDialog}>
          <form className="editor-form purchases-form" onSubmit={(event) => void saveOrder(event)}>
            <div className="form-grid purchases-order-details">
              <FormField label="Supplier"><select required value={orderDraft.supplier} onChange={(event) => setOrderDraft({ ...orderDraft, supplier: event.target.value })}><option value="">Select supplier</option>{suppliers.filter((supplier) => supplier.is_active).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></FormField>
              <FormField label="Order date"><input type="date" required value={orderDraft.order_date} onChange={(event) => setOrderDraft({ ...orderDraft, order_date: event.target.value })} /></FormField>
              <FormField label="Expected delivery"><input type="date" value={orderDraft.expected_delivery_date} onChange={(event) => setOrderDraft({ ...orderDraft, expected_delivery_date: event.target.value })} /></FormField>
              <FormField label="Delivery location"><input value={orderDraft.delivery_location} onChange={(event) => setOrderDraft({ ...orderDraft, delivery_location: event.target.value })} /></FormField>
            </div>
            <div className="purchases-section-heading"><h3>Order items</h3><button type="button" className="text-button" onClick={() => setOrderDraft({ ...orderDraft, items: [...orderDraft.items, emptyOrderLine()] })}><Plus size={14} /> Add line</button></div>
            {orderDraft.items.map((line, index) => (
              <div className="purchases-line-editor" key={`order-line-${index}`}>
                <select required value={line.item} onChange={(event) => {
                  const selected = items.find((item) => item.id === Number(event.target.value))
                  setOrderDraft({ ...orderDraft, items: orderDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, item: event.target.value, unit_of_measure: selected?.unit_of_measure ?? row.unit_of_measure } : row) })
                }}><option value="">Select item</option>{items.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                <input required type="number" min="0.001" step="0.001" aria-label="Quantity" placeholder="Qty" value={line.quantity} onChange={(event) => setOrderDraft({ ...orderDraft, items: orderDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row) })} />
                <input required aria-label="Unit" placeholder="Unit" value={line.unit_of_measure} onChange={(event) => setOrderDraft({ ...orderDraft, items: orderDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, unit_of_measure: event.target.value } : row) })} />
                <input required type="number" min="0" step="0.01" aria-label="Unit price UGX" placeholder="Unit price" value={line.unit_price_ugx} onChange={(event) => setOrderDraft({ ...orderDraft, items: orderDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, unit_price_ugx: event.target.value } : row) })} />
                <input type="number" min="0" max="100" step="0.01" aria-label="Discount percent" placeholder="Disc %" value={line.discount_percent} onChange={(event) => setOrderDraft({ ...orderDraft, items: orderDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, discount_percent: event.target.value } : row) })} />
                <input type="number" min="0" max="100" step="0.01" aria-label="Tax percent" placeholder="Tax %" value={line.tax_percent} onChange={(event) => setOrderDraft({ ...orderDraft, items: orderDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, tax_percent: event.target.value } : row) })} />
                {orderDraft.items.length > 1 && <button type="button" className="text-button purchases-danger-text" aria-label="Remove item" onClick={() => setOrderDraft({ ...orderDraft, items: orderDraft.items.filter((_, rowIndex) => rowIndex !== index) })}>Remove</button>}
              </div>
            ))}
            <FormField label="Notes"><textarea rows={2} value={orderDraft.notes} onChange={(event) => setOrderDraft({ ...orderDraft, notes: event.target.value })} /></FormField>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel={editingOrder ? 'Save draft' : 'Create draft'} />
          </form>
        </Modal>
      )}

      {dialog === 'receive' && receivingOrder && (
        <Modal className="purchases-form-modal" title={`Receive goods · ${receivingOrder.number}`} subtitle="Only accepted quantities increase stock. Confirmed receipts create inventory and GRNI journal entries." onClose={closeDialog}>
          <form className="editor-form purchases-form" onSubmit={(event) => void saveReceipt(event)}>
            <div className="form-grid">
              <FormField label="Delivery date"><input type="date" required value={receiptDraft.received_date} onChange={(event) => setReceiptDraft({ ...receiptDraft, received_date: event.target.value })} /></FormField>
              <FormField label="Delivery notes"><input value={receiptDraft.delivery_notes} onChange={(event) => setReceiptDraft({ ...receiptDraft, delivery_notes: event.target.value })} /></FormField>
            </div>
            {receiptDraft.items.map((line, index) => (
              <div className="purchases-line-editor receiving-line" key={line.purchase_order_line}>
                <strong>{line.item_name}<small>Remaining {formatNumber(line.quantity_remaining)} / {formatNumber(line.quantity_ordered)}</small></strong>
                <input required type="number" min="0" max={line.quantity_remaining} step="0.001" aria-label="Quantity received" value={line.quantity_received} onChange={(event) => setReceiptDraft({ ...receiptDraft, items: receiptDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity_received: event.target.value } : row) })} />
                <input type="number" min="0" step="0.001" aria-label="Quantity rejected" placeholder="Rejected" value={line.quantity_rejected} onChange={(event) => setReceiptDraft({ ...receiptDraft, items: receiptDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity_rejected: event.target.value } : row) })} />
                <input required type="number" min="0" step="0.01" aria-label="Unit cost" value={line.unit_cost_ugx} onChange={(event) => setReceiptDraft({ ...receiptDraft, items: receiptDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, unit_cost_ugx: event.target.value } : row) })} />
                <input aria-label="Batch number" placeholder="Batch" value={line.batch_number} onChange={(event) => setReceiptDraft({ ...receiptDraft, items: receiptDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, batch_number: event.target.value } : row) })} />
                <input type="date" aria-label="Expiry date" value={line.expiry_date} onChange={(event) => setReceiptDraft({ ...receiptDraft, items: receiptDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, expiry_date: event.target.value } : row) })} />
              </div>
            ))}
            {unconfirmedReceiptId && <button type="button" className="button button-outline" disabled={saving} onClick={() => void confirmReceipt(unconfirmedReceiptId)}>Retry confirmation</button>}
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel="Record and confirm" />
          </form>
        </Modal>
      )}

      {dialog === 'invoice' && (
        <Modal className="purchases-form-modal" title={editingInvoice ? 'Edit supplier invoice draft' : 'Record supplier invoice'} subtitle="Posting records accounts payable and purchase tax; it does not duplicate stock already received." onClose={closeDialog}>
          <form className="editor-form purchases-form" onSubmit={(event) => void saveInvoice(event)}>
            <div className="form-grid">
              <FormField label="Supplier"><select required value={invoiceDraft.supplier} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, supplier: event.target.value })}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></FormField>
              <FormField label="Supplier invoice number"><input required value={invoiceDraft.supplier_invoice_number} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, supplier_invoice_number: event.target.value })} /></FormField>
              <FormField label="Purchase order"><select value={invoiceDraft.purchase_order} onChange={(event) => {
                const order = orders.find((row) => row.id === Number(event.target.value))
                setInvoiceDraft({ ...invoiceDraft, purchase_order: event.target.value, supplier: order ? String(order.supplier) : invoiceDraft.supplier, goods_receipts: receipts.filter((receipt) => receipt.purchase_order === order?.id && receipt.status === 'confirmed').map((receipt) => receipt.id) })
              }}><option value="">No linked order</option>{orders.filter((order) => order.supplier === Number(invoiceDraft.supplier) && order.status !== 'cancelled').map((order) => <option key={order.id} value={order.id}>{order.number}</option>)}</select></FormField>
              <FormField label="Invoice date"><input type="date" required value={invoiceDraft.invoice_date} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, invoice_date: event.target.value })} /></FormField>
              <FormField label="Due date"><input type="date" value={invoiceDraft.due_date} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, due_date: event.target.value })} /></FormField>
              <FormField label="Linked goods receipts"><select multiple value={invoiceDraft.goods_receipts.map(String)} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, goods_receipts: Array.from(event.currentTarget.selectedOptions, (option) => Number(option.value)) })}>{receipts.filter((receipt) => receipt.status === 'confirmed' && (!invoiceDraft.purchase_order || receipt.purchase_order === Number(invoiceDraft.purchase_order))).map((receipt) => <option key={receipt.id} value={receipt.id}>{receipt.number}</option>)}</select></FormField>
            </div>
            <div className="purchases-section-heading"><h3>Invoice items</h3><button type="button" className="text-button" onClick={() => setInvoiceDraft({ ...invoiceDraft, items: [...invoiceDraft.items, emptyInvoiceLine()] })}><Plus size={14} /> Add line</button></div>
            {invoiceDraft.items.map((line, index) => (
              <div className="purchases-line-editor" key={`invoice-line-${index}`}>
                <select aria-label="Purchased item" value={line.item} onChange={(event) => {
                  const selected = items.find((item) => item.id === Number(event.target.value))
                  setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, item: event.target.value, description: selected?.name ?? row.description, unit_of_measure: selected?.unit_of_measure ?? row.unit_of_measure } : row) })
                }}><option value="">Non-stock item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                <input required aria-label="Description" placeholder="Description" value={line.description} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row) })} />
                <input required type="number" min="0.001" step="0.001" aria-label="Quantity" placeholder="Qty" value={line.quantity} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row) })} />
                <input required aria-label="Unit" placeholder="Unit" value={line.unit_of_measure} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, unit_of_measure: event.target.value } : row) })} />
                <input required type="number" min="0" step="0.01" aria-label="Unit price" placeholder="Unit price" value={line.unit_price_ugx} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, unit_price_ugx: event.target.value } : row) })} />
                <input type="number" min="0" max="100" step="0.01" aria-label="Discount percent" placeholder="Disc %" value={line.discount_percent} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, discount_percent: event.target.value } : row) })} />
                <input type="number" min="0" max="100" step="0.01" aria-label="Tax percent" placeholder="Tax %" value={line.tax_percent} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.map((row, rowIndex) => rowIndex === index ? { ...row, tax_percent: event.target.value } : row) })} />
                {invoiceDraft.items.length > 1 && <button type="button" className="text-button purchases-danger-text" aria-label="Remove invoice item" onClick={() => setInvoiceDraft({ ...invoiceDraft, items: invoiceDraft.items.filter((_, rowIndex) => rowIndex !== index) })}>Remove</button>}
              </div>
            ))}
            <FormField label="Invoice attachment (PDF or image)"><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setInvoiceAttachment(event.currentTarget.files?.[0] ?? null)} /></FormField>
            <FormField label="Notes"><textarea rows={2} value={invoiceDraft.notes} onChange={(event) => setInvoiceDraft({ ...invoiceDraft, notes: event.target.value })} /></FormField>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel={editingInvoice ? 'Update invoice draft' : 'Save invoice draft'} />
          </form>
        </Modal>
      )}

      {dialog === 'payment' && (
        <Modal className="purchases-form-modal" title="Record supplier payment" subtitle="Allocate the full payment across posted invoices; the ledger and invoice balances update atomically." onClose={closeDialog}>
          <form className="editor-form" onSubmit={(event) => void savePayment(event)}>
            <div className="form-grid">
              <FormField label="Supplier"><select required value={paymentDraft.supplier} onChange={(event) => {
                const first = invoices.find((invoice) => invoice.supplier === Number(event.target.value) && Number(invoice.outstanding_ugx) > 0 && invoice.status !== 'draft')
                setPaymentDraft({ ...paymentDraft, supplier: event.target.value, allocations: [{ invoice: first ? String(first.id) : '', amount_ugx: first?.outstanding_ugx ?? '' }] })
              }}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></FormField>
              <FormField label="Payment date"><input type="date" required value={paymentDraft.payment_date} onChange={(event) => setPaymentDraft({ ...paymentDraft, payment_date: event.target.value })} /></FormField>
              <FormField label="Payment method"><select value={paymentDraft.method} onChange={(event) => setPaymentDraft({ ...paymentDraft, method: event.target.value, payment_account: String(event.target.value === 'bank_transfer' ? settings?.bank_account : settings?.cash_account) })}><option value="cash">Cash</option><option value="mtn_mobile_money">MTN Mobile Money</option><option value="airtel_money">Airtel Money</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></FormField>
              <FormField label="Payment account"><select required value={paymentDraft.payment_account} onChange={(event) => setPaymentDraft({ ...paymentDraft, payment_account: event.target.value })}>{accounts.filter((account) => account.id === settings?.cash_account || account.id === settings?.bank_account).map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></FormField>
              <FormField label="Transaction reference"><input value={paymentDraft.transaction_reference} onChange={(event) => setPaymentDraft({ ...paymentDraft, transaction_reference: event.target.value })} /></FormField>
            </div>
            <div className="purchases-section-heading"><h3>Invoice allocations</h3><button type="button" className="text-button" onClick={() => setPaymentDraft({ ...paymentDraft, allocations: [...paymentDraft.allocations, { invoice: '', amount_ugx: '' }] })}><Plus size={14} /> Add invoice</button></div>
            {paymentDraft.allocations.map((allocation, index) => (
              <div className="purchases-line-editor payment-allocation" key={`allocation-${index}`}>
                <select required value={allocation.invoice} onChange={(event) => setPaymentDraft({ ...paymentDraft, allocations: paymentDraft.allocations.map((row, rowIndex) => rowIndex === index ? { ...row, invoice: event.target.value, amount_ugx: invoices.find((invoice) => invoice.id === Number(event.target.value))?.outstanding_ugx ?? '' } : row) })}>
                  <option value="">Select invoice</option>{availableInvoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.supplier_invoice_number} · balance {amount(invoice.outstanding_ugx)}</option>)}
                </select>
                <input required type="number" min="0.01" step="0.01" aria-label="Allocated amount" placeholder="Amount UGX" value={allocation.amount_ugx} onChange={(event) => setPaymentDraft({ ...paymentDraft, allocations: paymentDraft.allocations.map((row, rowIndex) => rowIndex === index ? { ...row, amount_ugx: event.target.value } : row) })} />
                {paymentDraft.allocations.length > 1 && <button type="button" className="text-button purchases-danger-text" onClick={() => setPaymentDraft({ ...paymentDraft, allocations: paymentDraft.allocations.filter((_, rowIndex) => rowIndex !== index) })}>Remove</button>}
              </div>
            ))}
            <strong className="purchases-payment-total">Payment total: {amount(paymentDraft.allocations.reduce((sum, row) => sum + Number(row.amount_ugx || 0), 0))}</strong>
            <FormField label="Payment notes"><textarea rows={2} value={paymentDraft.notes} onChange={(event) => setPaymentDraft({ ...paymentDraft, notes: event.target.value })} /></FormField>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel="Record payment" />
          </form>
        </Modal>
      )}

      {dialog === 'return' && returnContext && (
        <Modal title={`Return ${returnContext.line.item_name}`} subtitle="This reduces available stock and posts a supplier credit note and accounting entry." onClose={closeDialog}>
          <form className="editor-form" onSubmit={(event) => void saveReturn(event)}>
            <FormField label={`Return quantity (accepted: ${formatNumber(Number(returnContext.line.quantity_received) - Number(returnContext.line.quantity_rejected))} ${formatNumber(returnContext.line.quantity_ordered)})`}>
              <input required type="number" min="0.001" max={Number(returnContext.line.quantity_received) - Number(returnContext.line.quantity_rejected)} step="0.001" value={returnDraft.quantity} onChange={(event) => setReturnDraft({ ...returnDraft, quantity: event.target.value })} />
            </FormField>
            <FormField label="Related supplier invoice (optional)">
              <select value={returnDraft.invoice} onChange={(event) => setReturnDraft({ ...returnDraft, invoice: event.target.value })}>
                <option value="">Credit account / GRNI</option>
                {invoices.filter((invoice) => invoice.purchase_order === returnContext.receipt.purchase_order).map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.supplier_invoice_number}</option>)}
              </select>
            </FormField>
            <FormField label="Return reason"><textarea required rows={3} value={returnDraft.reason} onChange={(event) => setReturnDraft({ ...returnDraft, reason: event.target.value })} /></FormField>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel="Post return" />
          </form>
        </Modal>
      )}

      {dialog === 'reverse' && reversePayment && (
        <Modal title={`Reverse payment ${reversePayment.number}?`} subtitle="This adds a reversing journal entry; the original payment and audit record are retained." onClose={closeDialog}>
          <form className="editor-form" onSubmit={(event) => void reversePaymentAction(event)}>
            <p>{reversePayment.supplier_name} · {amount(reversePayment.amount_ugx)}</p>
            <FormField label="Reason for reversal"><textarea required minLength={5} rows={3} value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} /></FormField>
            {error && <div className="form-error" role="alert">{error}</div>}
            <FormActions saving={saving} onCancel={closeDialog} submitLabel="Reverse payment" />
          </form>
        </Modal>
      )}

      {dialog === 'profile' && selectedSupplier && (
        <Modal title={selectedSupplier.name} subtitle={`${selectedSupplier.contact_person || 'Supplier profile'} · ${selectedSupplier.phone || selectedSupplier.email || 'No contact details'}`} onClose={closeDialog}>
          <div className="supplier-profile-tabs">
            {(['overview', 'purchases', 'invoices', 'payments', 'statements'] as const).map((tab) => (
              <button key={tab} type="button" className={profileTab === tab ? 'is-active' : ''} onClick={() => {
                if (tab === 'statements') {
                  setStatement(null)
                  setStatementError('')
                }
                setProfileTab(tab)
              }}>{tab}</button>
            ))}
          </div>
          {profileTab === 'overview' && (
            <div className="supplier-profile-overview">
              <p><strong>Outstanding balance:</strong> {amount(selectedSupplier.outstanding_balance_ugx)}</p>
              <p><strong>Category:</strong> {selectedSupplier.category_name || '—'}</p>
              <p><strong>Payment terms:</strong> {selectedSupplier.payment_terms || '—'}</p>
              <p><strong>TIN:</strong> {selectedSupplier.tin || '—'}</p>
              <p><strong>Address:</strong> {selectedSupplier.address || '—'}</p>
              <p><strong>Payment details:</strong> {selectedSupplier.payment_details || '—'}</p>
              <p><strong>Supplied products:</strong> {selectedSupplier.products.map((id) => items.find((item) => item.id === id)?.name).filter(Boolean).join(', ') || '—'}</p>
            </div>
          )}
          {profileTab === 'purchases' && <ProfileOrderList orders={orders.filter((order) => order.supplier === selectedSupplier.id)} />}
          {profileTab === 'invoices' && <ProfileInvoiceList invoices={invoices.filter((invoice) => invoice.supplier === selectedSupplier.id)} />}
          {profileTab === 'payments' && <ProfilePaymentList payments={payments.filter((payment) => payment.supplier === selectedSupplier.id)} />}
          {profileTab === 'statements' && (
            statementError ? <div className="form-error" role="alert">{statementError}</div>
              : !statement ? <LoadingState label="Loading supplier statement…" />
                : <div className="table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{statement.entries.map((entry, index) => <tr key={`${entry.reference}-${index}`}><td>{showDate(entry.date)}</td><td>{entry.type}</td><td>{entry.reference}</td><td>{amount(entry.debit_ugx)}</td><td>{amount(entry.credit_ugx)}</td></tr>)}</tbody></table><strong>Outstanding: {amount(statement.outstanding_balance_ugx)}</strong></div>
          )}
          <div className="purchases-row-actions supplier-profile-actions">
            <button type="button" className="button button-outline button-small" onClick={() => openSupplier(selectedSupplier)}>Edit supplier</button>
            <button type="button" className="button button-primary button-small" onClick={() => openPayment(selectedSupplier.id)}>Record payment</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function MetricCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return <article className="purchases-metric-card"><span className="purchases-metric-icon">{icon}</span><div><span>{label}</span><strong>{value}</strong></div></article>
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`purchases-status purchases-status-${status.replaceAll('_', '-')}`}>{status.replaceAll('_', ' ')}</span>
}

function ProfileOrderList({ orders }: { orders: PurchaseOrder[] }) {
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>PO</th><th>Date</th><th>Total</th><th>Status</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td>{order.number}</td><td>{showDate(order.order_date)}</td><td>{amount(order.total_amount_ugx)}</td><td><StatusBadge status={order.status} /></td></tr>)}</tbody></table>{!orders.length && <p className="empty-inline">No purchase history.</p>}</div>
}

function ProfileInvoiceList({ invoices }: { invoices: SupplierInvoice[] }) {
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>Invoice</th><th>Due</th><th>Total</th><th>Balance</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id}><td>{invoice.supplier_invoice_number}</td><td>{showDate(invoice.due_date)}</td><td>{amount(invoice.total_ugx)}</td><td>{amount(invoice.outstanding_ugx)}</td></tr>)}</tbody></table>{!invoices.length && <p className="empty-inline">No supplier invoices.</p>}</div>
}

function ProfilePaymentList({ payments }: { payments: SupplierPayment[] }) {
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>Payment</th><th>Date</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{payment.number}</td><td>{showDate(payment.payment_date)}</td><td>{payment.method.replaceAll('_', ' ')}</td><td>{amount(payment.amount_ugx)}</td><td><StatusBadge status={payment.reversed_at ? 'reversed' : 'posted'} /></td></tr>)}</tbody></table>{!payments.length && <p className="empty-inline">No supplier payments.</p>}</div>
}

function PurchasingSettingsForm({
  settings,
  accounts,
  saving,
  onSave,
  onChange,
}: {
  settings: PurchasingSettings | null
  accounts: FinanceAccount[]
  saving: boolean
  onSave: (event: FormEvent<HTMLFormElement>) => void
  onChange: (settings: PurchasingSettings) => void
}) {
  if (!settings) return null
  const accountSelect = (
    field: keyof Omit<PurchasingSettings, 'approval_threshold_ugx'>,
    label: string,
    type: FinanceAccount['account_type'],
    optional = false,
  ) => (
    <FormField label={label} key={field}>
      <select
        value={settings[field] ?? ''}
        onChange={(event) => onChange({
          ...settings,
          [field]: event.target.value ? Number(event.target.value) : null,
        })}
      >
        {optional && <option value="">Not configured</option>}
        {accounts.filter((account) => account.account_type === type).map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
      </select>
    </FormField>
  )
  return (
    <details className="panel purchases-settings">
      <summary>Approval threshold & accounting mappings <ChevronDown size={16} /></summary>
      <form className="editor-form" onSubmit={onSave}>
        <div className="form-grid">
          <FormField label="Approval threshold (UGX)">
            <input type="number" min="0" step="0.01" value={settings.approval_threshold_ugx} onChange={(event) => onChange({ ...settings, approval_threshold_ugx: event.target.value })} />
          </FormField>
          {accountSelect('inventory_account', 'Inventory asset', 'asset')}
          {accountSelect('tax_asset_account', 'Purchase tax clearing', 'asset')}
          {accountSelect('grni_account', 'Goods received not invoiced', 'liability')}
          {accountSelect('payable_account', 'Accounts payable', 'liability')}
          {accountSelect('cash_account', 'Cash account', 'asset')}
          {accountSelect('bank_account', 'Bank account', 'asset')}
          {accountSelect('expense_account', 'Default operating expense', 'expense')}
          {accountSelect('sales_revenue_account', 'Sales revenue', 'income', true)}
          {accountSelect('accounts_receivable_account', 'Accounts receivable', 'asset', true)}
          {accountSelect('sales_tax_liability_account', 'Sales tax liability', 'liability', true)}
          {accountSelect('cogs_account', 'Cost of goods sold', 'expense', true)}
        </div>
        <div className="purchases-settings-actions">
          <button
            type="submit"
            className="button button-primary purchases-settings-save"
            disabled={saving}
          >
            {saving ? 'Saving settings…' : 'Save settings'}
          </button>
        </div>
      </form>
    </details>
  )
}
