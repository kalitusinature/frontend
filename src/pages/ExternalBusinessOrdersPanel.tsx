import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { FileDown, Plus, Search, Truck, UtensilsCrossed } from 'lucide-react'
import { ApiError, api } from '../api'
import type {
  ExternalBusinessOrder,
  ExternalInventoryLocation,
  ExternalMenuProduct,
  ExternalOrderReport,
} from '../types'
import { RecordPaymentModal } from '../components/RecordPaymentModal'
import {
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Modal,
  StatusPill,
} from '../components/ui'
import { formatDateTime, formatNumber, formatUGX } from '../utils'
import './ExternalBusinessOrdersPanel.css'

type DraftItem = {
  product_id: number | ''
  quantity: number
  unit_price_ugx: number
  special_instructions: string
}

type DetailSection =
  | 'details'
  | 'preparation'
  | 'ingredients'
  | 'delivery'
  | 'invoice'
  | 'activity'

const orderStatuses = [
  ['all', 'All orders'],
  ['new', 'Pending confirmation'],
  ['accepted', 'Confirmed'],
  ['preparing', 'Preparing'],
  ['ready', 'Ready'],
  ['partially_delivered', 'Partially delivered'],
  ['completed', 'Delivered'],
  ['cancelled', 'Cancelled'],
]

const sections: Array<{ value: DetailSection; label: string }> = [
  { value: 'details', label: 'Order details' },
  { value: 'preparation', label: 'Food preparation' },
  { value: 'ingredients', label: 'Ingredients & stock' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'invoice', label: 'Invoice & payments' },
  { value: 'activity', label: 'Activity history' },
]

function statusLabel(status: string) {
  return ({
    new: 'Pending confirmation',
    accepted: 'Confirmed',
    preparing: 'Preparing',
    ready: 'Ready',
    partially_delivered: 'Partially delivered',
    completed: 'Delivered',
    cancelled: 'Cancelled',
  } as Record<string, string>)[status] ?? status
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ExternalBusinessOrdersPanel({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [tab, setTab] = useState<'orders' | 'reports'>('orders')
  const [menu, setMenu] = useState<ExternalMenuProduct[]>([])
  const [locations, setLocations] = useState<ExternalInventoryLocation[]>([])
  const [orders, setOrders] = useState<ExternalBusinessOrder[]>([])
  const [selected, setSelected] = useState<ExternalBusinessOrder | null>(null)
  const [selectedSection, setSelectedSection] = useState<DetailSection>('details')
  const [status, setStatus] = useState('all')
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [deliveryOpen, setDeliveryOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [report, setReport] = useState<ExternalOrderReport | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')
  const [reportExporting, setReportExporting] = useState('')
  const [reportStart, setReportStart] = useState('')
  const [reportEnd, setReportEnd] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [deliveryNotes, setDeliveryNotes] = useState('')
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10))
  const [requiredDate, setRequiredDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [locationId, setLocationId] = useState<number | ''>('')
  const [discount, setDiscount] = useState(0)
  const [taxRate, setTaxRate] = useState(0)
  const [deliveryCharge, setDeliveryCharge] = useState(0)
  const [draftItems, setDraftItems] = useState<DraftItem[]>([
    { product_id: '', quantity: 1, unit_price_ugx: 0, special_instructions: '' },
  ])
  const [dispatchPerson, setDispatchPerson] = useState('')
  const [receiverName, setReceiverName] = useState('')
  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10))
  const [dispatchNotes, setDispatchNotes] = useState('')
  const [dispatchQuantities, setDispatchQuantities] = useState<Record<number, number>>({})
  const [cancelReason, setCancelReason] = useState('')

  const listFilters = useMemo(
    () => ({ status, query, start, end }),
    [status, query, start, end],
  )

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      api.externalOrderMenu(token),
      api.externalOrders(token, listFilters),
    ])
      .then(([menuResult, orderResult]) => {
        if (!active) return
        setMenu(menuResult.products)
        setLocations(menuResult.locations)
        setLocationId((current) => current || menuResult.locations[0]?.id || '')
        setOrders(orderResult)
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load external business orders.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, listFilters, refreshKey])

  useEffect(() => {
    if (tab !== 'reports') return
    let active = true
    setReportLoading(true)
    setReportError('')
    api.externalOrderReport(token, { start: reportStart, end: reportEnd })
      .then((result) => {
        if (active) setReport(result)
      })
      .catch((requestError: unknown) => {
        if (active) setReportError(
          requestError instanceof Error ? requestError.message : 'Could not load sales reports.',
        )
      })
      .finally(() => {
        if (active) setReportLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, tab, reportStart, reportEnd, refreshKey])

  const syncSelected = (order: ExternalBusinessOrder) => {
    setSelected(order)
    setOrders((current) => current.map((item) => item.id === order.id ? order : item))
    setRefreshKey((current) => current + 1)
  }

  const reloadSelected = async () => {
    if (!selected) return
    const updated = await api.externalOrderDetail(token, selected.id)
    syncSelected(updated)
  }

  const addDraftItem = () => setDraftItems((items) => [
    ...items,
    { product_id: '', quantity: 1, unit_price_ugx: 0, special_instructions: '' },
  ])

  const updateDraftItem = (index: number, patch: Partial<DraftItem>) => {
    setDraftItems((items) => items.map((item, current) =>
      current === index ? { ...item, ...patch } : item,
    ))
  }

  const createOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!locationId) {
      setError('Add an active inventory location before creating an order.')
      return
    }
    if (draftItems.some((item) => !item.product_id || item.quantity < 1 || item.unit_price_ugx < 1)) {
      setError('Choose a menu item and valid quantity and price for each line.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const created = await api.createExternalOrder(token, {
        business_name: businessName,
        contact_person: contactPerson,
        phone,
        email,
        delivery_address: address,
        delivery_notes: deliveryNotes,
        order_date: orderDate,
        required_delivery_date: requiredDate || null,
        payment_due_date: dueDate || null,
        inventory_location_id: locationId,
        discount_ugx: discount,
        tax_rate_percent: taxRate,
        delivery_charge_ugx: deliveryCharge,
        items: draftItems.map((item) => ({
          product_id: item.product_id,
          quantity: item.quantity,
          unit_price_ugx: item.unit_price_ugx,
          special_instructions: item.special_instructions,
        })),
      })
      setCreateOpen(false)
      setBusinessName('')
      setContactPerson('')
      setPhone('')
      setEmail('')
      setAddress('')
      setDeliveryNotes('')
      setRequiredDate('')
      setDueDate('')
      setDiscount(0)
      setTaxRate(0)
      setDeliveryCharge(0)
      setDraftItems([{ product_id: '', quantity: 1, unit_price_ugx: 0, special_instructions: '' }])
      syncSelected(created)
      setSelectedSection('ingredients')
      notify(`${created.reference} created; review ingredient availability before confirming.`)
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : requestError instanceof Error
            ? requestError.message
            : 'Could not create the external order.',
      )
    } finally {
      setSaving(false)
    }
  }

  const runAction = async (
    action: 'confirm' | 'prepare' | 'ready' | 'cancel',
    payload: Record<string, unknown> = {},
  ) => {
    if (!selected) return
    setSaving(true)
    setError('')
    try {
      const updated = await api.externalOrderAction(token, selected.id, action, payload)
      syncSelected(updated)
      if (action === 'ready') notify(`${updated.reference} is ready and the invoice was generated.`)
      else if (action === 'prepare') notify(`Preparation started for ${updated.reference}.`)
      else if (action === 'confirm') notify(`${updated.reference} confirmed and ingredients reserved.`)
      else notify(`${updated.reference} cancelled.`)
      setCancelReason('')
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : requestError instanceof Error
            ? requestError.message
            : 'Could not update this order.',
      )
      setRefreshKey((current) => current + 1)
    } finally {
      setSaving(false)
    }
  }

  const createDelivery = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) return
    const items = selected.items
      .map((item) => ({
        order_item_id: item.id,
        quantity: dispatchQuantities[item.id] || 0,
      }))
      .filter((item) => item.quantity > 0)
    if (!items.length) {
      setError('Enter at least one quantity to dispatch.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const updated = await api.createExternalOrderDelivery(token, selected.id, {
        items,
        delivery_person: dispatchPerson,
        delivery_date: deliveryDate,
        notes: dispatchNotes,
      })
      syncSelected(updated)
      setDeliveryOpen(false)
      setDispatchPerson('')
      setDispatchNotes('')
      setDispatchQuantities({})
      notify(`Delivery dispatched for ${updated.reference}.`)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not dispatch this delivery.',
      )
    } finally {
      setSaving(false)
    }
  }

  const confirmDelivery = async (deliveryId: number) => {
    if (!selected || !receiverName.trim()) {
      setError('Enter the receiving person’s name before confirming delivery.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const updated = await api.confirmExternalOrderDelivery(
        token,
        selected.id,
        deliveryId,
        receiverName.trim(),
      )
      syncSelected(updated)
      setReceiverName('')
      notify(`Delivery confirmed for ${updated.reference}.`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not confirm delivery.')
    } finally {
      setSaving(false)
    }
  }

  const downloadInvoice = async () => {
    if (!selected) return
    setSaving(true)
    setError('')
    try {
      const blob = await api.downloadExternalOrderInvoice(token, selected.id)
      saveBlob(blob, `${selected.invoice?.number || selected.reference}-invoice.pdf`)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not download invoice.')
    } finally {
      setSaving(false)
    }
  }

  const exportReport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setReportExporting(format)
    setReportError('')
    try {
      const blob = await api.downloadExternalOrderReport(
        token,
        { start: reportStart, end: reportEnd },
        format,
      )
      saveBlob(blob, `external-order-report.${format}`)
    } catch (requestError) {
      setReportError(requestError instanceof Error ? requestError.message : 'Could not export report.')
    } finally {
      setReportExporting('')
    }
  }

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setQuery(queryInput.trim())
  }

  return (
    <section className="external-orders">
      <div className="external-orders-heading">
        <div>
          <span className="eyebrow">Orders workspace</span>
          <h2>External Business Orders</h2>
          <p>Prepare Kalitusi menu products for business customers using existing recipes and stock.</p>
        </div>
        <button type="button" className="button button-primary" onClick={() => setCreateOpen(true)}>
          <Plus size={16} /> Create external order
        </button>
      </div>
      <div className="external-workspace-tabs" role="tablist" aria-label="External order views">
        <button type="button" role="tab" aria-selected={tab === 'orders'} onClick={() => setTab('orders')}>Orders</button>
        <button type="button" role="tab" aria-selected={tab === 'reports'} onClick={() => setTab('reports')}>Sales reports</button>
      </div>

      {tab === 'orders' ? (
        <>
          <div className="external-order-toolbar">
            <form className="search-form" onSubmit={submitSearch}>
              <Search size={16} />
              <input
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                placeholder="Search reference, business or contact"
                aria-label="Search external orders"
              />
              <button type="submit">Search</button>
            </form>
            <select aria-label="Filter external orders by status" value={status} onChange={(event) => setStatus(event.target.value)}>
              {orderStatuses.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
            <label><span>From</span><input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
            <label><span>To</span><input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
            <span className="toolbar-count">{orders.length} orders</span>
          </div>
          {error && !selected && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
          {loading ? <LoadingState label="Loading external orders…" /> : orders.length ? (
            <div className="table-wrap">
              <table className="data-table external-orders-table">
                <thead><tr><th>Order</th><th>Business / contact</th><th>Food items</th><th>Delivery date</th><th>Total</th><th>Balance</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td><button className="external-order-reference" type="button" onClick={() => { setSelected(order); setSelectedSection('details'); setError('') }}>{order.reference}</button><small>{order.order_date}</small></td>
                      <td><strong>{order.business_name}</strong><small>{order.contact_person} · {order.phone}</small></td>
                      <td>{order.items.map((item) => `${item.quantity} × ${item.product_name}`).join(', ')}</td>
                      <td>{order.required_delivery_date || '—'}</td>
                      <td>{formatUGX(order.total_ugx)}</td>
                      <td>{formatUGX(order.balance_ugx)}</td>
                      <td><StatusPill status={order.status} label={statusLabel(order.status)} /></td>
                      <td><button className="button button-outline button-small" type="button" onClick={() => { setSelected(order); setSelectedSection('details'); setError('') }}>View</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="panel"><EmptyState title="No external orders yet" description="Create an order for a business customer. Menu items will use Kalitusi’s saved recipes and inventory." /></div>}
        </>
      ) : (
        <div className="external-report">
          <div className="external-order-toolbar">
            <label><span>From</span><input type="date" value={reportStart} onChange={(event) => setReportStart(event.target.value)} /></label>
            <label><span>To</span><input type="date" value={reportEnd} onChange={(event) => setReportEnd(event.target.value)} /></label>
            <div className="external-export-actions">
              {(['pdf', 'xlsx', 'csv'] as const).map((format) => (
                <button key={format} type="button" className="button button-outline button-small" disabled={Boolean(reportExporting)} onClick={() => void exportReport(format)}>
                  <FileDown size={14} /> {reportExporting === format ? 'Exporting…' : format.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {reportError && <ErrorState message={reportError} />}
          {reportLoading ? <LoadingState label="Calculating external sales…" /> : report && (
            <>
              <div className="external-summary-cards">
                <SummaryCard label="External orders" value={report.summary.orders.toLocaleString()} />
                <SummaryCard label="Sales" value={formatUGX(report.summary.sales_ugx)} />
                <SummaryCard label="Food cost" value={formatUGX(report.summary.cost_ugx)} />
                <SummaryCard label="Gross profit" value={formatUGX(report.summary.gross_profit_ugx)} />
                <SummaryCard label="Outstanding" value={formatUGX(report.summary.outstanding_ugx)} />
              </div>
              <div className="table-wrap">
                <table className="data-table external-orders-table external-report-table">
                  <thead><tr><th>Order</th><th>Date</th><th>Business</th><th>Food items</th><th>Sales</th><th>Food cost</th><th>Gross profit</th><th>Paid / due</th></tr></thead>
                  <tbody>{report.rows.map((row) => (
                    <tr key={String(row.order)}>
                      <td data-label="Order">{row.order}</td>
                      <td data-label="Date">{row.date}</td>
                      <td data-label="Business">{row.customer}</td>
                      <td data-label="Food items">{row.items}</td>
                      <td data-label="Sales">{formatUGX(Number(row.sales_ugx))}</td>
                      <td data-label="Food cost">{formatUGX(Number(row.ingredient_and_preparation_cost_ugx))}</td>
                      <td data-label="Gross profit">{formatUGX(Number(row.gross_profit_ugx))}</td>
                      <td data-label="Paid / due">
                        {formatUGX(Number(row.paid_ugx))} / {formatUGX(Number(row.outstanding_ugx))}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
                {!report.rows.length && <p className="empty-inline">No external order activity for this date range.</p>}
              </div>
              <BreakdownTable title="Sales by food item" rows={report.breakdowns.sales_by_item} />
              <BreakdownTable title="Sales by external customer" rows={report.breakdowns.sales_by_customer} />
              <BreakdownTable title="Ingredient consumption and cost" rows={report.breakdowns.ingredient_consumption} />
              <BreakdownTable title="Outstanding invoices" rows={report.breakdowns.outstanding_invoices} />
              <BreakdownTable title="Payments received" rows={report.breakdowns.payments_received} />
            </>
          )}
        </div>
      )}

      {createOpen && (
        <Modal className="external-order-create-modal" title="Create external business order" subtitle="The customer is recorded as a Kalitusi customer; no external business account is created." onClose={() => !saving && setCreateOpen(false)}>
          <form className="editor-form external-order-form" onSubmit={(event) => void createOrder(event)}>
            <h3>Customer information</h3>
            <div className="form-grid">
              <FormField label="Business name"><input required value={businessName} onChange={(event) => setBusinessName(event.target.value)} /></FormField>
              <FormField label="Contact person"><input required value={contactPerson} onChange={(event) => setContactPerson(event.target.value)} /></FormField>
              <FormField label="Phone number"><input required value={phone} onChange={(event) => setPhone(event.target.value)} /></FormField>
              <FormField label="Email (optional)"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></FormField>
              <FormField label="Inventory location">
                <select required value={locationId} onChange={(event) => setLocationId(Number(event.target.value))}>
                  {locations.map((location) => <option value={location.id} key={location.id}>{location.name}</option>)}
                </select>
              </FormField>
              <FormField label="Order date"><input type="date" required value={orderDate} onChange={(event) => setOrderDate(event.target.value)} /></FormField>
              <FormField label="Required delivery date"><input type="date" value={requiredDate} onChange={(event) => setRequiredDate(event.target.value)} /></FormField>
              <FormField label="Payment due date"><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></FormField>
            </div>
            <FormField label="Delivery address"><textarea required rows={2} value={address} onChange={(event) => setAddress(event.target.value)} /></FormField>
            <FormField label="Delivery notes"><textarea rows={2} value={deliveryNotes} onChange={(event) => setDeliveryNotes(event.target.value)} /></FormField>
            <div className="external-draft-heading"><h3>Food items</h3><button type="button" className="button button-outline button-small" onClick={addDraftItem}><Plus size={14} /> Add food item</button></div>
            {draftItems.map((item, index) => (
              <div className="external-draft-line" key={index}>
                <FormField label="Kalitusi menu product">
                  <select
                    required
                    value={item.product_id}
                    onChange={(event) => {
                      const product = menu.find((entry) => entry.id === Number(event.target.value))
                      updateDraftItem(index, { product_id: product?.id || '', unit_price_ugx: product?.price_ugx || 0 })
                    }}
                  >
                    <option value="">Select a recipe-based menu product</option>
                    {menu.map((product) => <option key={product.id} value={product.id}>{product.name} · {formatUGX(product.price_ugx)}</option>)}
                  </select>
                </FormField>
                <FormField label="Quantity"><input type="number" min="1" max="99" required value={item.quantity} onChange={(event) => updateDraftItem(index, { quantity: Number(event.target.value) })} /></FormField>
                <FormField label="Selling price (UGX)"><input type="number" min="1" step="1" required value={item.unit_price_ugx} onChange={(event) => updateDraftItem(index, { unit_price_ugx: Number(event.target.value) })} /></FormField>
                <FormField label="Special preparation instructions"><input value={item.special_instructions} onChange={(event) => updateDraftItem(index, { special_instructions: event.target.value })} /></FormField>
                {draftItems.length > 1 && <button type="button" className="external-remove-line" onClick={() => setDraftItems((items) => items.filter((_, current) => current !== index))}>Remove</button>}
              </div>
            ))}
            <h3>Charges</h3>
            <div className="form-grid">
              <FormField label="Discount (UGX)"><input type="number" min="0" step="1" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} /></FormField>
              <FormField label="Tax rate (%)"><input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(event) => setTaxRate(Number(event.target.value))} /></FormField>
              <FormField label="Delivery charge (UGX)"><input type="number" min="0" step="1" value={deliveryCharge} onChange={(event) => setDeliveryCharge(Number(event.target.value))} /></FormField>
            </div>
            {error && <ErrorState message={error} />}
            <div className="external-create-cost-note">
              <UtensilsCrossed size={16} />
              Menu items require an active saved recipe. Ingredient availability is calculated from Kalitusi stock when the order is reviewed.
            </div>
            <div className="external-modal-actions">
              <button type="button" className="button button-outline" disabled={saving} onClick={() => setCreateOpen(false)}>Cancel</button>
              <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Creating…' : 'Create order'}</button>
            </div>
          </form>
        </Modal>
      )}

      {selected && (
        <Modal title={`${selected.reference} · ${selected.business_name}`} subtitle={`${statusLabel(selected.status)} · Created ${formatDateTime(selected.created_at)}`} onClose={() => { setSelected(null); setError('') }}>
          <div className="external-order-detail">
            <StatusPill status={selected.status} label={statusLabel(selected.status)} />
            <div className="external-detail-tabs" role="tablist">
              {sections.map((section) => <button type="button" role="tab" aria-selected={selectedSection === section.value} key={section.value} onClick={() => setSelectedSection(section.value)}>{section.label}</button>)}
            </div>
            {error && <ErrorState message={error} />}

            {selectedSection === 'details' && (
              <div className="external-detail-section">
                <div className="external-detail-grid">
                  <Detail label="Business" value={selected.business_name} />
                  <Detail label="Contact person" value={selected.contact_person} />
                  <Detail label="Phone" value={selected.phone} />
                  <Detail label="Order date" value={selected.order_date} />
                  <Detail label="Required delivery" value={selected.required_delivery_date || 'Not set'} />
                  <Detail label="Inventory location" value={selected.inventory_location || 'Not set'} />
                  <Detail label="Delivery address" value={selected.delivery_address} />
                  <Detail label="Delivery notes" value={selected.delivery_notes || 'None'} />
                </div>
                <div className="table-wrap"><table className="data-table"><thead><tr><th>Food</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>{selected.items.map((item) => <tr key={item.id}><td>{item.product_name}</td><td>{item.quantity}</td><td>{formatUGX(item.unit_price_ugx)}</td><td>{formatUGX(item.line_total_ugx)}</td></tr>)}</tbody></table></div>
                <div className="external-totals">
                  <Detail label="Subtotal" value={formatUGX(selected.subtotal_ugx)} />
                  <Detail label="Discount" value={formatUGX(selected.discount_ugx)} />
                  <Detail label={`Tax (${selected.tax_rate_percent}%)`} value={formatUGX(selected.tax_ugx)} />
                  <Detail label="Delivery" value={formatUGX(selected.delivery_charge_ugx)} />
                  <Detail label="Total" value={formatUGX(selected.total_ugx)} />
                </div>
              </div>
            )}

            {selectedSection === 'preparation' && (
              <div className="external-detail-section">
                {selected.items.map((item) => <article className="external-prep-card" key={item.id}>
                  <div><strong>{item.quantity} × {item.product_name}</strong><span>{item.special_instructions || 'No special preparation instructions'}</span></div>
                  <div className="external-prep-progress">Prepared for order: {['preparing', 'ready', 'partially_delivered', 'completed'].includes(selected.status) ? item.quantity : 0} / {item.quantity}</div>
                </article>)}
                {selected.special_instructions && <p><strong>Customer instructions:</strong> {selected.special_instructions}</p>}
                <WorkflowActions order={selected} busy={saving} onAction={(action) => void runAction(action)} />
              </div>
            )}

            {selectedSection === 'ingredients' && (
              <div className="external-detail-section">
                <p className={selected.can_prepare_completely ? 'external-stock-ok' : 'external-stock-short'}>
                  {selected.can_prepare_completely ? 'Available to prepare completely. Confirming reserves these ingredients.' : 'Insufficient stock. Replenish the listed ingredients before confirming.'}
                </p>
                <div className="table-wrap"><table className="data-table"><thead><tr><th>Ingredient</th><th>Required</th><th>Available</th><th>Reserved</th><th>Consumed</th><th>Est. cost</th><th>Movement</th></tr></thead><tbody>{selected.ingredients.map((ingredient) => <tr key={ingredient.id}><td>{ingredient.item}<small>{ingredient.sku} · {ingredient.location}</small></td><td>{formatNumber(ingredient.required_quantity)} {ingredient.unit}</td><td className={ingredient.sufficient ? '' : 'external-stock-short'}>{formatNumber(ingredient.available_quantity)} {ingredient.unit}</td><td>{formatNumber(ingredient.reserved_quantity)}</td><td>{formatNumber(ingredient.consumed_quantity)}</td><td>{formatUGX(Number(ingredient.total_cost_ugx))}</td><td>{ingredient.movement_reference || '—'}</td></tr>)}</tbody></table></div>
                <WorkflowActions order={selected} busy={saving} onAction={(action) => void runAction(action)} />
              </div>
            )}

            {selectedSection === 'delivery' && (
              <div className="external-detail-section">
                {selected.status === 'ready' || selected.status === 'partially_delivered' ? <button type="button" className="button button-primary" onClick={() => setDeliveryOpen(true)}><Truck size={15} /> Create dispatch</button> : null}
                {!selected.deliveries.length && <p className="empty-inline">No delivery records yet.</p>}
                {selected.deliveries.map((delivery) => <article className="external-delivery-card" key={delivery.id}>
                  <header><strong>{delivery.reference}</strong><StatusPill status={delivery.status === 'delivered' ? 'completed' : 'ready'} label={delivery.status} /></header>
                  <p>{delivery.delivery_date} · {delivery.delivery_person}</p>
                  <ul>{delivery.items.map((item) => <li key={item.order_item_id}>{item.quantity} × {item.product_name}</li>)}</ul>
                  {delivery.status === 'dispatched' && <div className="external-confirm-delivery">
                    <input aria-label="Receiving person's name" placeholder="Receiving person's name" value={receiverName} onChange={(event) => setReceiverName(event.target.value)} />
                    <button type="button" className="button button-outline button-small" disabled={saving} onClick={() => void confirmDelivery(delivery.id)}>Confirm received</button>
                  </div>}
                  {delivery.received_by && <p>Received by {delivery.received_by}</p>}
                </article>)}
              </div>
            )}

            {selectedSection === 'invoice' && (
              <div className="external-detail-section">
                {selected.invoice ? <>
                  <div className="external-detail-grid">
                    <Detail label="Invoice number" value={selected.invoice.number} />
                    <Detail label="Due date" value={selected.invoice.due_date || 'On delivery'} />
                    <Detail label="Amount paid" value={formatUGX(selected.amount_paid_ugx)} />
                    <Detail label="Remaining balance" value={formatUGX(selected.balance_ugx)} />
                  </div>
                  <div className="external-modal-actions">
                    <button type="button" className="button button-outline" disabled={saving} onClick={() => void downloadInvoice()}><FileDown size={15} /> Download invoice PDF</button>
                    {selected.balance_ugx > 0 && <button type="button" className="button button-primary" onClick={() => setPaymentOpen(true)}>Record payment</button>}
                  </div>
                </> : <p className="empty-inline">The sales invoice is generated when preparation is marked ready.</p>}
              </div>
            )}

            {selectedSection === 'activity' && (
              <div className="external-detail-section external-activity">
                {selected.activity.map((activity, index) => <article key={`${activity.created_at}-${index}`}>
                  <span className="external-activity-dot" />
                  <div><strong>{activity.action.replaceAll('_', ' ')}</strong><small>{activity.actor} · {formatDateTime(activity.created_at)}</small></div>
                </article>)}
                {!selected.activity.length && <p className="empty-inline">No activity recorded.</p>}
              </div>
            )}

            {selected.status !== 'completed' && selected.status !== 'cancelled' && (
              <div className="external-cancel">
                <input aria-label="Cancellation reason" placeholder="Reason required to cancel" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
                <button type="button" className="button button-outline" disabled={saving || !cancelReason.trim()} onClick={() => void runAction('cancel', { reason: cancelReason.trim() })}>Cancel order</button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {deliveryOpen && selected && (
        <Modal title={`Dispatch · ${selected.reference}`} subtitle="Enter only quantities dispatched now. Remaining quantities can be delivered later." onClose={() => !saving && setDeliveryOpen(false)}>
          <form className="editor-form" onSubmit={(event) => void createDelivery(event)}>
            <div className="form-grid">
              <FormField label="Delivery person"><input required value={dispatchPerson} onChange={(event) => setDispatchPerson(event.target.value)} /></FormField>
              <FormField label="Delivery date"><input type="date" required value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} /></FormField>
            </div>
            {selected.items.map((item) => <FormField label={`${item.product_name} · ${item.remaining_quantity} remaining`} key={item.id}>
              <input
                type="number"
                min="0"
                max={item.remaining_quantity}
                value={dispatchQuantities[item.id] || 0}
                onChange={(event) => setDispatchQuantities((values) => ({ ...values, [item.id]: Number(event.target.value) }))}
              />
            </FormField>)}
            <FormField label="Delivery notes"><textarea rows={2} value={dispatchNotes} onChange={(event) => setDispatchNotes(event.target.value)} /></FormField>
            {error && <ErrorState message={error} />}
            <div className="external-modal-actions"><button type="button" className="button button-outline" onClick={() => setDeliveryOpen(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Create dispatch'}</button></div>
          </form>
        </Modal>
      )}

      {paymentOpen && selected && (
        <RecordPaymentModal
          token={token}
          orderId={selected.id}
          reference={selected.reference}
          totalDue={selected.total_ugx}
          amountPaid={selected.amount_paid_ugx}
          balance={selected.balance_ugx}
          customerEmail=""
          notify={notify}
          onClose={() => setPaymentOpen(false)}
          onSaved={() => {
            setPaymentOpen(false)
            void reloadSelected()
          }}
        />
      )}
    </section>
  )
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return <article className="external-summary-card"><span>{label}</span><strong>{value}</strong></article>
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="external-detail-field"><span>{label}</span><strong>{value}</strong></div>
}

function BreakdownTable({
  title,
  rows,
}: {
  title: string
  rows: Array<Record<string, string | number>>
}) {
  const columns = rows.length ? Object.keys(rows[0]) : []
  return (
    <section className="external-breakdown">
      <h3>{title}</h3>
      {rows.length ? (
        <div className="table-wrap">
          <table className="data-table external-orders-table external-breakdown-table">
            <thead><tr>{columns.map((column) => <th key={column}>{column.replaceAll('_', ' ')}</th>)}</tr></thead>
            <tbody>{rows.map((row, index) => (
              <tr key={`${String(row[columns[0]])}-${index}`}>
                {columns.map((column) => <td key={column} data-label={column.replaceAll('_', ' ')}>
                  {column.endsWith('_ugx') ? formatUGX(Number(row[column])) : row[column]}
                </td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="empty-inline">No data for this date range.</p>}
    </section>
  )
}

function WorkflowActions({
  order,
  busy,
  onAction,
}: {
  order: ExternalBusinessOrder
  busy: boolean
  onAction: (action: 'confirm' | 'prepare' | 'ready') => void
}) {
  if (order.status === 'new') {
    return <button type="button" className="button button-primary" disabled={busy || !order.can_prepare_completely} onClick={() => onAction('confirm')}>Confirm and reserve ingredients</button>
  }
  if (order.status === 'accepted') {
    return <button type="button" className="button button-primary" disabled={busy} onClick={() => onAction('prepare')}>Start preparation and issue ingredients</button>
  }
  if (order.status === 'preparing') {
    return <button type="button" className="button button-primary" disabled={busy} onClick={() => onAction('ready')}>Mark ready and generate invoice</button>
  }
  return null
}
