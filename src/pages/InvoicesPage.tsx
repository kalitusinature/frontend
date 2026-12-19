import { useEffect, useMemo, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  Download,
  Eye,
  FilePlus2,
  Plus,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import type {
  Lodge,
  PaymentMethod,
  Product,
  Reservation,
  SalesDocument,
  SalesDocumentCategory,
  SalesDocumentInput,
  InvoiceResponsiblePerson,
} from '../types'
import { FormField, Modal } from '../components/ui'
import { formatUGX } from '../utils'
import './InvoicesPage.css'

type InvoiceItem = {
  id: number
  productId?: number
  description: string
  quantity: string
  unitPrice: string
  chargeMode: 'quantity' | 'days_nights' | 'one_time'
}

type BookingVehicle = {
  registration_number?: string
  has_rooftop_tent?: boolean
  rooftop_tents?: number | string
}

type Invoice = {
  id?: number
  number: string
  category: SalesDocumentCategory
  date: string
  dueDate: string
  customerName: string
  companyName: string
  customerEmail: string
  customerPhone: string
  service: string
  location: string
  lodgeId?: number
  reservationId?: number
  startDate: string
  endDate: string
  note: string
  bookingDetails: Record<string, unknown>
  kind: 'invoice' | 'receipt'
  paymentMethod: PaymentMethod
  amountPaid: string
  items: InvoiceItem[]
}

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card_at_counter', label: 'Card at counter' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
]

const invoiceLogoPath = `${import.meta.env.BASE_URL}kalitusi-invoice-logo.png`

const documentStyles = `
  .invoice-document{box-sizing:border-box;width:100%;max-width:613px;min-height:745px;margin:0 auto;padding:38px 53px 24px;background:#fff;color:#111;font:12px Arial,Helvetica,sans-serif}
  .invoice-document *{box-sizing:border-box}
  .invoice-document-header{display:grid;grid-template-columns:minmax(90px,1fr) minmax(140px,1.6fr) minmax(85px,1fr);align-items:center;gap:12px;min-height:112px}
  .invoice-document-logo{display:block;width:100%;max-width:105px;height:90px;object-fit:contain}
  .invoice-document-brand{text-align:center}
  .invoice-document-brand-name{font-family:Georgia,"Times New Roman",serif;font-size:25px;letter-spacing:1px;line-height:1.15}
  .invoice-document-brand-subtitle{margin-top:6px;font-family:Georgia,"Times New Roman",serif;font-size:15px}
  .invoice-document-website{margin-top:6px;font-size:10px}
  .invoice-document-title{text-align:center}
  .invoice-document-title strong{display:block;color:#aaa;font-size:21px;font-weight:400;text-transform:uppercase}
  .invoice-document-title small{display:block;margin-top:8px;font-size:7px;overflow-wrap:anywhere}
  .invoice-document-rule{display:none}
  .invoice-document-meta{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px;min-height:126px;margin:3px 0 5px}
  .invoice-document-meta-left,.invoice-document-meta-right{display:grid;align-content:start;gap:6px}
  .invoice-document-meta-line{display:flex;align-items:end;gap:3px;min-width:0;min-height:20px}
  .invoice-document-meta-label{font-size:11px;font-weight:700;white-space:nowrap;text-transform:uppercase}
  .invoice-document-meta-value{display:flex;flex:1;align-items:flex-end;min-width:0;min-height:20px;border-bottom:1px dotted #111;padding:0 0 1px;font-size:12px;font-weight:700;line-height:1.05;overflow-wrap:anywhere}
  .invoice-document-meta-right .invoice-document-meta-label{font-size:11px}
  .invoice-document-meta-right .invoice-document-meta-value{font-size:12px}
  .invoice-document-meta-right .invoice-document-date-value{font-size:clamp(8px,3.5vw,12px);white-space:nowrap;overflow-wrap:normal}
  .invoice-document-table{width:100%;border-collapse:collapse;table-layout:fixed}
  .invoice-document-table th,.invoice-document-table td{height:39px;padding:4px 6px;border:2px solid #111;text-align:center}
  .invoice-document-table th{height:25px;background:#fff;color:#aaa;font-size:9px;font-weight:700;text-transform:uppercase}
  .invoice-document-table th:first-child,.invoice-document-table td:first-child{text-align:left;padding-left:18px}
  .invoice-document-table td{font-size:14px;font-weight:600}
  .invoice-document-table .invoice-document-number{white-space:nowrap}
  .invoice-document-table .invoice-document-amount{font-size:15px;font-weight:700}
  .invoice-document-table .invoice-document-empty td{height:32px}
  .invoice-document-total-row td{height:30px;border-top:2px solid #111;font-weight:700}
  .invoice-document-total-paid{margin-left:12px;font-size:.6em;font-weight:400;white-space:nowrap}
  .invoice-document-foot{margin:7px 5px 0}
  .invoice-document-payment{display:grid;gap:7px}
  .invoice-document-payment-line{display:flex;justify-content:space-between;align-items:center;gap:8px;white-space:nowrap;font-size:clamp(7px,2.8vw,10px)}
  .invoice-document-payment-line span{white-space:nowrap}
  .invoice-document-bank-line{font-size:9px;white-space:normal}
  .invoice-document-note{grid-column:1 / -1;margin:8px 0 0;font-size:12px;white-space:pre-wrap}
  .invoice-document-thanks{margin-top:48px;text-align:center;font-size:20px;font-weight:700}
  @media(max-width:600px){.invoice-document{min-height:700px;padding:22px 18px}.invoice-document-header{grid-template-columns:75px minmax(0,1fr) 65px;gap:7px;min-height:98px}.invoice-document-logo{width:75px;height:78px}.invoice-document-brand-name{font-size:21px}.invoice-document-brand-subtitle{margin-top:4px;font-size:13px}.invoice-document-website{margin-top:4px;font-size:10px}.invoice-document-title strong{font-size:16px}.invoice-document-title small{font-size:7px}.invoice-document-meta{grid-template-columns:minmax(0,1fr);gap:10px;min-height:0}.invoice-document-meta-left,.invoice-document-meta-right{gap:7px}.invoice-document-meta-line{gap:4px;min-height:23px}.invoice-document-meta-label{font-size:12px}.invoice-document-meta-value{font-size:13px}.invoice-document-table th{font-size:9px}.invoice-document-table th,.invoice-document-table td{height:36px;padding:4px 3px;border-width:1px}.invoice-document-table th:first-child,.invoice-document-table td:first-child{padding-left:7px}.invoice-document-table td{font-size:12px}.invoice-document-table .invoice-document-amount{font-size:13px}.invoice-document-table .invoice-document-empty td{height:36px}.invoice-document-foot{grid-template-columns:1fr;gap:4px;margin:7px 3px}.invoice-document-payment{font-size:11px}.invoice-document-thanks{margin-top:40px;font-size:19px}}
  @page{size:A4;margin:0}
  @media print{html,body{margin:0;padding:0}.invoice-document{width:100%;max-width:none;min-height:0;margin:0;padding:10mm}.invoice-document-header,.invoice-document-meta,.invoice-document-table tr{break-inside:avoid}.invoice-document-thanks{margin-top:58px}}
`

function localDate(): string {
  const date = new Date()
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

async function loadInvoiceLogo(): Promise<string> {
  const response = await fetch(invoiceLogoPath)
  if (!response.ok) throw new Error('Could not load the resort logo for this document.')
  const image = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Could not prepare the resort logo for this document.'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the resort logo.'))
    reader.readAsDataURL(image)
  })
}

function newInvoiceNumber(): string {
  const date = new Date()
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0'),
  ].join('')
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `INV-${stamp}-${suffix}`
}

function createBlankInvoice(category: SalesDocumentCategory = 'menu'): Invoice {
  return {
    number: newInvoiceNumber(),
    category,
    date: localDate(),
    dueDate: '',
    customerName: '',
    companyName: '',
    customerEmail: '',
    customerPhone: '',
    service: '',
    location: 'Fort Portal',
    startDate: '',
    endDate: '',
    note: '',
    bookingDetails: {},
    kind: 'invoice',
    paymentMethod: 'cash',
    amountPaid: '0',
    items: [{
      id: Date.now(),
      description: '',
      quantity: '1',
      unitPrice: '',
      chargeMode: 'quantity',
    }],
  }
}

function formatInvoiceDate(value: string): string {
  if (!value) return '—'
  const date = new Date(`${value}T00:00:00`)
  const day = date.getDate()
  const suffix = day % 100 >= 11 && day % 100 <= 13
    ? 'th'
    : day % 10 === 1
      ? 'st'
      : day % 10 === 2
        ? 'nd'
        : day % 10 === 3
          ? 'rd'
          : 'th'
  return `${day}${suffix} ${new Intl.DateTimeFormat('en-UG', { month: 'short', year: 'numeric' }).format(date)}`
}

function bookingNights(arrival: string, departure: string): number {
  if (!arrival || !departure || departure <= arrival) return 1
  return Math.max(
    1,
    Math.round(
      (new Date(`${departure}T00:00:00`).getTime() -
        new Date(`${arrival}T00:00:00`).getTime()) / 86_400_000,
    ),
  )
}

function InvoiceDocument({ invoice, logoUrl }: { invoice: Invoice; logoUrl: string }) {
  const vehicles: BookingVehicle[] = Array.isArray(invoice.bookingDetails.vehicles)
    ? invoice.bookingDetails.vehicles as BookingVehicle[]
    : []
  const items = invoice.items
    .filter((item) => item.description.trim())
    .map((item) => ({
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      chargeMode: item.chargeMode,
    }))
  const total = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
  const paid = Number(invoice.amountPaid) || 0
  const balance = Math.max(0, total - paid)
  const contact = invoice.customerPhone.trim() || '—'
  const formatAmount = (amount: number) => new Intl.NumberFormat('en-UG').format(amount)
  const dateLabel = invoice.category === 'cottage' && invoice.startDate && invoice.endDate
    ? `${formatInvoiceDate(invoice.startDate)} – ${formatInvoiceDate(invoice.endDate)}`
    : formatInvoiceDate(invoice.date)
  const emptyRows = Math.max(0, 7 - items.length)

  return (
    <article className="invoice-document">
      <style>{documentStyles}</style>
      <header className="invoice-document-header">
        <img className="invoice-document-logo" src={logoUrl} alt="Kalitusi Nature Resort logo" />
        <div className="invoice-document-brand">
          <div className="invoice-document-brand-name">KALITUSI</div>
          <div className="invoice-document-brand-subtitle">NATURE RESORT</div>
          <div className="invoice-document-website">www.kalitusi.com</div>
        </div>
        <div className="invoice-document-title">
          <strong>{invoice.kind}</strong>
          <small>{invoice.number}</small>
        </div>
      </header>
      <div className="invoice-document-rule" />
      <section className="invoice-document-meta">
        <div className="invoice-document-meta-left">
          <div className="invoice-document-meta-line">
            <span className="invoice-document-meta-label">NAME:</span>
            <strong className="invoice-document-meta-value">
              {invoice.customerName.trim() || 'Walk-in customer'}
            </strong>
          </div>
          {invoice.companyName.trim() && (
            <div className="invoice-document-meta-line">
              <span className="invoice-document-meta-label">COMPANY:</span>
              <strong className="invoice-document-meta-value">{invoice.companyName.trim()}</strong>
            </div>
          )}
          <div className="invoice-document-meta-line">
            <span className="invoice-document-meta-label">LOCATION:</span>
            <strong className="invoice-document-meta-value">
              {invoice.location.trim() || '—'}
            </strong>
          </div>
          <div className="invoice-document-meta-line">
            <span className="invoice-document-meta-label">PHONE NUMBER:</span>
            <strong className="invoice-document-meta-value">{contact}</strong>
          </div>
          {invoice.customerEmail && (
            <div className="invoice-document-meta-line">
              <span className="invoice-document-meta-label">Email:</span>
              <strong className="invoice-document-meta-value">{invoice.customerEmail}</strong>
            </div>
          )}
        </div>
        <div className="invoice-document-meta-right">
          <div className="invoice-document-meta-line">
            <span className="invoice-document-meta-label">Service:</span>
            <strong className="invoice-document-meta-value">{invoice.service.trim() || '—'}</strong>
          </div>
          {invoice.category === 'others' ? (
            <>
              <div className="invoice-document-meta-line">
                <span className="invoice-document-meta-label">Arrival:</span>
                <strong className="invoice-document-meta-value invoice-document-date-value">
                  {invoice.startDate ? formatInvoiceDate(invoice.startDate) : 'Not specified'}
                </strong>
              </div>
              <div className="invoice-document-meta-line">
                <span className="invoice-document-meta-label">Departure:</span>
                <strong className="invoice-document-meta-value invoice-document-date-value">
                  {invoice.endDate ? formatInvoiceDate(invoice.endDate) : 'Not specified'}
                </strong>
              </div>
            </>
          ) : (
            <div className="invoice-document-meta-line">
              <span className="invoice-document-meta-label">Date:</span>
              <strong className="invoice-document-meta-value invoice-document-date-value">{dateLabel}</strong>
            </div>
          )}
          {invoice.dueDate && (
            <div className="invoice-document-meta-line">
              <span className="invoice-document-meta-label">Due date:</span>
              <strong className="invoice-document-meta-value invoice-document-date-value">
                {formatInvoiceDate(invoice.dueDate)}
              </strong>
            </div>
          )}
          {invoice.category === 'others' && (
            <>
              {invoice.bookingDetails.service_category && (
                <div className="invoice-document-meta-line">
                  <span className="invoice-document-meta-label">Booking type:</span>
                  <strong className="invoice-document-meta-value">
                    {String(invoice.bookingDetails.service_category)}
                  </strong>
                </div>
              )}
              {invoice.bookingDetails.number_of_people !== undefined && (
                <div className="invoice-document-meta-line">
                  <span className="invoice-document-meta-label">Guests:</span>
                  <strong className="invoice-document-meta-value">
                    {String(invoice.bookingDetails.number_of_people)}
                  </strong>
                </div>
              )}
              {invoice.bookingDetails.responsible_person_name && (
                <div className="invoice-document-meta-line">
                  <span className="invoice-document-meta-label">Responsible:</span>
                  <strong className="invoice-document-meta-value">
                    {String(invoice.bookingDetails.responsible_person_name)}
                  </strong>
                </div>
              )}
              {vehicles.map((vehicle, index) => (
                <div className="invoice-document-meta-line" key={`document-vehicle-${index}`}>
                  <span className="invoice-document-meta-label">Vehicle {index + 1}:</span>
                  <strong className="invoice-document-meta-value">
                    {[vehicle.registration_number || '4x4', vehicle.has_rooftop_tent
                      ? `${Number(vehicle.rooftop_tents) || 0} rooftop tent(s)`
                      : 'No rooftop tent'].join(' · ')}
                  </strong>
                </div>
              ))}
              {invoice.bookingDetails.equipment && (
                <div className="invoice-document-meta-line">
                  <span className="invoice-document-meta-label">Equipment:</span>
                  <strong className="invoice-document-meta-value">
                    {String(invoice.bookingDetails.equipment)}
                  </strong>
                </div>
              )}
              {invoice.bookingDetails.payment_received_date && (
                <div className="invoice-document-meta-line">
                  <span className="invoice-document-meta-label">Paid date:</span>
                  <strong className="invoice-document-meta-value">
                    {formatInvoiceDate(String(invoice.bookingDetails.payment_received_date))}
                  </strong>
                </div>
              )}
              {invoice.bookingDetails.payment_reference && (
                <div className="invoice-document-meta-line">
                  <span className="invoice-document-meta-label">Payment ref:</span>
                  <strong className="invoice-document-meta-value">
                    {String(invoice.bookingDetails.payment_reference)}
                  </strong>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      <table className="invoice-document-table">
        <colgroup>
          <col style={{ width: '33%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '23%' }} />
          <col style={{ width: '34%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Description</th>
            <th className="invoice-document-number">
              {invoice.category === 'others' ? 'Qty / duration' : 'Qty'}
            </th>
            <th className="invoice-document-number">
              {invoice.category === 'others' ? 'Rate / charge' : 'Unit cost'}
            </th>
            <th className="invoice-document-number">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.description}-${index}`}>
              <td>{item.description}</td>
              <td className="invoice-document-number">
                {item.chargeMode === 'one_time'
                  ? 'Once'
                  : item.chargeMode === 'days_nights'
                    ? `${item.quantity} Nights`
                    : item.quantity}
              </td>
              <td className="invoice-document-number">{formatAmount(item.unitPrice)}</td>
              <td className="invoice-document-number invoice-document-amount">
                {formatAmount(item.quantity * item.unitPrice)}
              </td>
            </tr>
          ))}
          {Array.from({ length: emptyRows }, (_, index) => (
            <tr className="invoice-document-empty" key={`empty-${index}`}>
              <td>&nbsp;</td><td /><td /><td />
            </tr>
          ))}
          <tr className="invoice-document-total-row">
            <td colSpan={3}>
              <span className="invoice-document-total-label">TOTAL BAL:</span>
              {paid > 0 && (
                <small className="invoice-document-total-paid">PAID: {formatAmount(paid)} UGX</small>
              )}
            </td>
            <td className="invoice-document-number invoice-document-amount">
              UGX {formatAmount(balance)}
            </td>
          </tr>
        </tbody>
      </table>
      <section className="invoice-document-foot">
        <div className="invoice-document-payment">
          <div className="invoice-document-payment-line">
            <span>AIRTEL PAY 4396292</span>
            <span>MOMO 571554</span>
            <span>TEL. 0200907407 / 0393101675</span>
          </div>
          <div className="invoice-document-bank-line">
            BANK: Absa Bank · ACCOUNT NAME: Kalitusi Nature Resort LTD · ACCOUNT NUMBER: 6010343540
          </div>
          {invoice.note && <p className="invoice-document-note">{invoice.note}</p>}
        </div>
      </section>
      <div className="invoice-document-thanks">THANK YOU</div>
    </article>
  )
}

async function loadCottageReservations(token: string): Promise<Reservation[]> {
  const reservations: Reservation[] = []
  let page = 1
  let response = await api.reservations(token, {
    status: 'all',
    page,
    pageSize: 100,
    ordering: '-created_at',
  })
  reservations.push(...response.results)
  while (response.next) {
    page += 1
    response = await api.reservations(token, {
      status: 'all',
      page,
      pageSize: 100,
      ordering: '-created_at',
    })
    reservations.push(...response.results)
  }
  return reservations.filter(
    (reservation) => !['declined', 'cancelled'].includes(reservation.status),
  )
}

export function InvoicesPage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [invoice, setInvoice] = useState(createBlankInvoice)
  const [category, setCategory] = useState<SalesDocumentCategory>('menu')
  const [cottageSource, setCottageSource] = useState<'reservation' | 'walk-in'>('walk-in')
  const [products, setProducts] = useState<Product[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [productsError, setProductsError] = useState('')
  const [responsiblePeople, setResponsiblePeople] = useState<InvoiceResponsiblePerson[]>([])
  const [responsiblePeopleLoading, setResponsiblePeopleLoading] = useState(true)
  const [responsiblePeopleError, setResponsiblePeopleError] = useState('')
  const [lodges, setLodges] = useState<Lodge[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [cottageLoading, setCottageLoading] = useState(true)
  const [cottageError, setCottageError] = useState('')
  const [error, setError] = useState('')
  const [productId, setProductId] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [clearItemsOpen, setClearItemsOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [resendingInvoiceId, setResendingInvoiceId] = useState<number | null>(null)
  const [deletingDocument, setDeletingDocument] = useState<SalesDocument | null>(null)
  const [deletingDocumentId, setDeletingDocumentId] = useState<number | null>(null)
  const [ledgerActionError, setLedgerActionError] = useState('')
  const [ledgerPage, setLedgerPage] = useState(1)
  const [ledgerRefresh, setLedgerRefresh] = useState(0)
  const [ledgerResult, setLedgerResult] = useState<{
    key: string
    response?: { count: number; results: SalesDocument[]; next: string | null; previous: string | null }
    error?: string
  } | null>(null)

  useEffect(() => {
    let active = true
    api.products(token)
      .then((rows) => {
        if (active) {
          setProducts(rows.filter((product) => product.is_available))
          setProductsError('')
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setProductsError(
            requestError instanceof Error ? requestError.message : 'Could not load menu items.',
          )
        }
      })
      .finally(() => {
        if (active) setProductsLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    let active = true
    Promise.all([api.lodges(token), loadCottageReservations(token)])
      .then(([lodgeRows, reservationRows]) => {
        if (!active) return
        setLodges(lodgeRows)
        setReservations(reservationRows)
        setCottageError('')
      })
      .catch((requestError: unknown) => {
        if (active) {
          setCottageError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load cottages and reservations.',
          )
        }
      })
      .finally(() => {
        if (active) setCottageLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const ledgerKey = `${token}:${category}:${ledgerPage}:${ledgerRefresh}`

  useEffect(() => {
    let active = true
    api.salesDocuments(token, category, { page: ledgerPage })
      .then((response) => {
        if (active) setLedgerResult({ key: ledgerKey, response })
      })
      .catch((requestError: unknown) => {
        if (active) {
          setLedgerResult({
            key: ledgerKey,
            error: requestError instanceof Error
              ? requestError.message
              : `Could not load ${category} documents.`,
          })
        }
      })
    return () => {
      active = false
    }
  }, [token, category, ledgerPage, ledgerRefresh, ledgerKey])

  const ledger = ledgerResult?.key === ledgerKey ? ledgerResult.response?.results ?? [] : []
  const ledgerCount = ledgerResult?.key === ledgerKey ? ledgerResult.response?.count ?? 0 : 0
  const ledgerLoading = ledgerResult?.key !== ledgerKey
  const ledgerError = ledgerResult?.key === ledgerKey ? ledgerResult.error ?? '' : ''
  const ledgerCountLabel = ledgerLoading
    ? 'Loading…'
    : ledgerError
      ? 'Unavailable'
      : `${ledgerCount} document${ledgerCount === 1 ? '' : 's'}`

  const enteredItems = useMemo(
    () => invoice.items.filter((item) => item.description.trim() || item.unitPrice.trim()),
    [invoice.items],
  )
  const total = useMemo(
    () => enteredItems.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
      0,
    ),
    [enteredItems],
  )
  const paid = Number(invoice.amountPaid) || 0
  const bookingVehicles: BookingVehicle[] = Array.isArray(invoice.bookingDetails.vehicles)
    ? invoice.bookingDetails.vehicles as BookingVehicle[]
    : []

  useEffect(() => {
    let active = true
    api.invoiceResponsiblePeople(token)
      .then((people) => {
        if (active) {
          setResponsiblePeople(people)
          setResponsiblePeopleError('')
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setResponsiblePeopleError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load active staff members.',
          )
        }
      })
      .finally(() => {
        if (active) setResponsiblePeopleLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const mutateInvoice = (update: (current: Invoice) => Invoice) => {
    setInvoice((current) => update(
      current.id ? { ...current, id: undefined, number: newInvoiceNumber() } : current,
    ))
  }

  const updateInvoice = (updates: Partial<Invoice>) => {
    mutateInvoice((current) => ({ ...current, ...updates }))
  }

  const updateItem = (id: number, updates: Partial<InvoiceItem>) => {
    mutateInvoice((current) => ({
      ...current,
      items: current.items.map((item) => item.id === id ? { ...item, ...updates } : item),
    }))
  }

  const updateBookingDate = (field: 'startDate' | 'endDate', value: string) => {
    mutateInvoice((current) => {
      const startDate = field === 'startDate' ? value : current.startDate
      const endDate = field === 'endDate' ? value : current.endDate
      const nights = bookingNights(startDate, endDate)
      return {
        ...current,
        [field]: value,
        ...(field === 'startDate' ? { date: value || current.date } : {}),
        items: current.items.map((item) => (
          item.chargeMode === 'days_nights'
            ? { ...item, quantity: String(nights) }
            : item
        )),
      }
    })
  }

  const updateVehicle = (index: number, updates: Partial<BookingVehicle>) => {
    const vehicles = bookingVehicles.map((vehicle, vehicleIndex) => (
      vehicleIndex === index ? { ...vehicle, ...updates } : vehicle
    ))
    updateInvoice({
      bookingDetails: { ...invoice.bookingDetails, vehicles },
    })
  }

  const addVehicle = () => {
    updateInvoice({
      bookingDetails: {
        ...invoice.bookingDetails,
        vehicles: [
          ...bookingVehicles,
          { registration_number: '', has_rooftop_tent: false, rooftop_tents: 0 },
        ],
      },
    })
  }

  const removeVehicle = (index: number) => {
    updateInvoice({
      bookingDetails: {
        ...invoice.bookingDetails,
        vehicles: bookingVehicles.filter((_, vehicleIndex) => vehicleIndex !== index),
      },
    })
  }

  const addProduct = () => {
    const product = products.find((item) => String(item.id) === productId)
    if (!product) return
    mutateInvoice((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          id: Date.now() + current.items.length,
          productId: product.id,
          description: product.name,
          quantity: '1',
          unitPrice: String(product.price_ugx),
          chargeMode: 'quantity',
        },
      ],
    }))
    setProductId('')
    setError('')
  }

  const addCustomItem = () => {
    mutateInvoice((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          id: Date.now() + current.items.length,
          description: '',
          quantity: '1',
          unitPrice: '',
          chargeMode: 'quantity',
        },
      ],
    }))
  }

  const validate = (): string => {
    if (!enteredItems.length && invoice.kind === 'receipt') {
      return 'Add at least one item before creating a receipt.'
    }
    for (const item of enteredItems) {
      if (!item.description.trim()) return 'Enter a description for every invoice item.'
      if (!Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1) {
        return 'Each quantity must be a whole number greater than zero.'
      }
      if (!Number.isSafeInteger(Number(item.unitPrice)) || Number(item.unitPrice) < 0) {
        return 'Enter each unit price in whole UGX.'
      }
      if (category === 'cottage' && Number(item.unitPrice) < 1) {
        return 'Enter a cottage price per night in whole UGX.'
      }
    }
    if (!Number.isSafeInteger(total)) return 'The invoice total is too large.'
    if (!Number.isSafeInteger(paid) || paid < 0 || paid > total) {
      return 'Amount paid must be a whole UGX amount no greater than the total.'
    }
    if (invoice.kind === 'receipt' && paid < 1) {
      return 'Record an amount paid before creating a receipt.'
    }
    if (category === 'others' && invoice.kind === 'invoice' && !invoice.customerEmail.trim()) {
      return 'Enter the customer email address so the booking confirmation can be sent.'
    }
    if (category === 'others' && (invoice.startDate || invoice.endDate)) {
      if (!invoice.startDate || !invoice.endDate) return 'Enter both the arrival and departure dates.'
    } else if (category === 'others') {
      return 'Enter both the arrival and departure dates.'
    }
    if (category === 'others' && invoice.endDate <= invoice.startDate) {
      return 'Departure must be after arrival.'
    }
    if (category === 'others') {
      if (bookingVehicles.length > 20) return 'Add no more than 20 vehicles to one booking.'
      if (bookingVehicles.some((vehicle) => (
        vehicle.has_rooftop_tent &&
        (!Number.isSafeInteger(Number(vehicle.rooftop_tents)) ||
          Number(vehicle.rooftop_tents) < 1 ||
          Number(vehicle.rooftop_tents) > 99)
      ))) {
        return 'Enter a whole rooftop-tent count from 1 to 99 for each equipped vehicle.'
      }
    }
    if (category === 'cottage') {
      if (cottageSource === 'reservation' && !invoice.reservationId) {
        return 'Select an existing cottage reservation.'
      }
      if (cottageSource === 'walk-in') {
        if (!invoice.lodgeId) return 'Select a cottage for this walk-in.'
        if (!invoice.startDate || !invoice.endDate) {
          return 'Enter the cottage check-in and check-out dates.'
        }
        if (invoice.endDate <= invoice.startDate) {
          return 'Check-out must be after check-in.'
        }
      }
    }
    return ''
  }

  const saveToLedger = async () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    if (invoice.id) {
      setError('This document is already saved. Make a change or start a new document to save another.')
      return
    }
    setSaving(true)
    setError('')
    const bookingDetails = category === 'others'
      ? {
          ...invoice.bookingDetails,
          arrival_date: invoice.startDate || null,
          departure_date: invoice.endDate || null,
          ...(Array.isArray(invoice.bookingDetails.vehicles)
            ? {
                vehicles: bookingVehicles.map((vehicle) => ({
                  registration_number: vehicle.registration_number?.trim() ?? '',
                  has_rooftop_tent: Boolean(vehicle.has_rooftop_tent),
                  rooftop_tents: vehicle.has_rooftop_tent
                    ? Number(vehicle.rooftop_tents) || 0
                    : 0,
                })),
              }
            : {}),
        }
      : invoice.bookingDetails
    const input: SalesDocumentInput = {
      document_type: invoice.kind,
      customer_name: invoice.customerName.trim(),
      company_name: invoice.companyName.trim(),
      customer_email: invoice.customerEmail.trim(),
      customer_phone: invoice.customerPhone.trim(),
      service: invoice.service.trim(),
      location: invoice.location.trim(),
      document_date: invoice.date,
      due_date: invoice.dueDate || null,
      note: invoice.note.trim(),
      booking_details: bookingDetails,
      payment_method: invoice.paymentMethod,
      amount_paid_ugx: paid,
      items: enteredItems.map((item) => ({
        ...(item.productId ? { product_id: item.productId } : {}),
        description: item.description.trim(),
        quantity: Number(item.quantity),
        charge_mode: item.chargeMode,
        unit_cost_ugx: Number(item.unitPrice),
      })),
      ...(category === 'cottage'
        ? {
            lodge_id: invoice.lodgeId,
            reservation_id: invoice.reservationId,
            start_date: invoice.startDate || null,
            end_date: invoice.endDate || null,
          }
        : category === 'others'
          ? {
              start_date: invoice.startDate || null,
              end_date: invoice.endDate || null,
            }
          : {}),
    }
    try {
      const saved = await api.createSalesDocument(token, category, input)
      setInvoice((current) => ({
        ...current,
        id: saved.id,
        number: saved.number,
        customerName: saved.customer_name,
        companyName: saved.company_name,
        customerEmail: saved.customer_email,
        customerPhone: saved.customer_phone,
        service: saved.service,
        location: saved.location,
        date: saved.document_date,
        dueDate: saved.due_date ?? '',
        startDate: saved.start_date ?? '',
        endDate: saved.end_date ?? '',
        lodgeId: saved.lodge ?? undefined,
        reservationId: saved.reservation ?? undefined,
        amountPaid: String(saved.amount_paid_ugx),
        items: saved.items.map((item) => ({
          id: item.id,
          productId: item.product_id ?? undefined,
          description: item.description,
          quantity: String(item.quantity),
          unitPrice: String(item.unit_cost_ugx),
          chargeMode: item.charge_mode ?? 'quantity',
        })),
      }))
      setLedgerRefresh((value) => value + 1)
      notify(`${saved.number} saved to the ${category} invoice ledger.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this document.')
    } finally {
      setSaving(false)
    }
  }

  const resendInvoiceEmail = async (documentId: number) => {
    setResendingInvoiceId(documentId)
    setError('')
    try {
      await api.resendSalesDocumentInvoiceEmail(token, category, documentId)
      setLedgerRefresh((value) => value + 1)
      notify('Invoice email resend requested.')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not resend the invoice email.',
      )
    } finally {
      setResendingInvoiceId(null)
    }
  }

  const deleteSavedDocument = async () => {
    if (!deletingDocument) return
    const saved = deletingDocument
    setDeletingDocumentId(saved.id)
    setLedgerActionError('')
    try {
      await api.deleteSalesDocument(token, saved.category, saved.id)
      setDeletingDocument(null)
      if (invoice.id === saved.id) {
        setInvoice(createBlankInvoice(saved.category))
        setCottageSource('walk-in')
        setPreviewOpen(false)
      }
      if (ledger.length === 1 && ledgerPage > 1) {
        setLedgerPage((page) => page - 1)
      } else {
        setLedgerRefresh((value) => value + 1)
      }
      notify(`${saved.number} and its linked records were deleted. Accounting and inventory history is retained for audit.`)
    } catch (requestError) {
      setLedgerActionError(
        requestError instanceof Error
          ? requestError.message
          : `Could not delete ${saved.number}.`,
      )
    } finally {
      setDeletingDocumentId(null)
    }
  }

  const getDocumentPdfFile = async (): Promise<File> => {
    const markup = renderToStaticMarkup(
      <InvoiceDocument invoice={invoice} logoUrl={await loadInvoiceLogo()} />,
    )
    const renderRoot = document.createElement('div')
    renderRoot.style.cssText = 'position:fixed;top:0;left:0;width:794px;visibility:hidden;pointer-events:none'
    renderRoot.innerHTML = markup
    document.body.appendChild(renderRoot)

    const documentElement = renderRoot.querySelector<HTMLElement>('.invoice-document')
    if (!documentElement) {
      renderRoot.remove()
      throw new Error('Could not prepare this document for PDF export.')
    }

    Object.assign(documentElement.style, {
      width: '794px',
      maxWidth: 'none',
      minHeight: '0',
      margin: '0',
    })

    try {
      await Promise.all(
        Array.from(documentElement.querySelectorAll('img')).map((image) => image.decode()),
      )
      const { default: html2pdf } = await import('html2pdf.js')
      const pdf = await html2pdf()
        .set({
          margin: 0,
          image: { type: 'jpeg', quality: 0.96 },
          html2canvas: {
            backgroundColor: '#ffffff',
            scale: 2,
            windowWidth: 794,
            onclone: (clonedDocument: Document) => {
              const clonedRoot = clonedDocument.querySelector('.invoice-document')?.parentElement
              if (clonedRoot instanceof HTMLElement) clonedRoot.style.visibility = 'visible'
            },
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(documentElement)
        .outputPdf('blob')

      if (!(pdf instanceof Blob) || pdf.type !== 'application/pdf') {
        throw new Error('Could not generate a PDF for this document.')
      }

      return new File([pdf], `${invoice.number.toLowerCase()}.pdf`, { type: 'application/pdf' })
    } finally {
      renderRoot.remove()
    }
  }

  const downloadFile = (file: File) => {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const download = async () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    try {
      downloadFile(await getDocumentPdfFile())
      notify('Invoice PDF downloaded.')
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Could not download this document.')
    }
  }

  const print = () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    const invoiceElement = document.getElementById('invoice-print-area')
    if (!invoiceElement) {
      setError('Could not find the invoice preview to print.')
      return
    }

    const printRoot = document.createElement('div')
    printRoot.id = 'invoice-print-root'
    printRoot.appendChild(invoiceElement.cloneNode(true))
    const previousTitle = document.title
    const cleanup = () => {
      printRoot.remove()
      document.body.classList.remove('invoice-printing')
      document.title = previousTitle
    }

    document.body.classList.add('invoice-printing')
    document.title = ''
    document.body.appendChild(printRoot)
    try {
      window.print()
    } finally {
      cleanup()
    }
  }

  const share = async () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    const shareData = {
      title: `${invoice.kind === 'invoice' ? 'Invoice' : 'Receipt'} ${invoice.number}`,
      text: `Kalitusi Nature Resort ${invoice.kind} ${invoice.number} · Total ${formatUGX(total)} · Balance ${formatUGX(total - paid)}`,
    }
    try {
      const file = await getDocumentPdfFile()
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ ...shareData, files: [file] })
      } else {
        downloadFile(file)
        if (navigator.share) {
          await navigator.share({ title: shareData.title, text: shareData.text })
        } else {
          window.location.href = `mailto:?subject=${encodeURIComponent(shareData.title)}&body=${encodeURIComponent(shareData.text)}`
        }
        notify('PDF downloaded. Attach it to your message to share the invoice.')
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name === 'AbortError') return
      setError(shareError instanceof Error ? shareError.message : 'Could not share this document.')
    }
  }

  const startNewInvoice = () => {
    if (
      !invoice.id &&
      (
        invoice.items.some((item) => item.description || item.unitPrice) ||
        invoice.customerName ||
        invoice.companyName
      ) &&
      !window.confirm('Start a new invoice? The current unsaved invoice will be cleared.')
    ) return
    setInvoice(createBlankInvoice(category))
    setCottageSource('walk-in')
    setError('')
    setProductId('')
  }

  const changeCategory = (nextCategory: SalesDocumentCategory) => {
    if (nextCategory === category) return
    setCategory(nextCategory)
    setInvoice(createBlankInvoice(nextCategory))
    setCottageSource('walk-in')
    setLedgerPage(1)
    setError('')
    setProductId('')
  }

  const selectReservation = (id: string) => {
    const reservation = reservations.find((entry) => String(entry.id) === id)
    if (!reservation) {
      setInvoice(createBlankInvoice('cottage'))
      setError('')
      return
    }
    const nights = Math.max(1, Math.round(
      (new Date(`${reservation.check_out}T00:00:00`).getTime() -
        new Date(`${reservation.check_in}T00:00:00`).getTime()) /
        86_400_000,
    ))
    setInvoice({
      ...createBlankInvoice('cottage'),
      customerName: reservation.guest_name,
      customerEmail: reservation.email,
      customerPhone: reservation.phone,
      service: reservation.lodge_name,
      date: reservation.check_in,
      startDate: reservation.check_in,
      endDate: reservation.check_out,
      lodgeId: reservation.lodge,
      reservationId: reservation.id,
      amountPaid: String(reservation.amount_paid_ugx),
      items: [{
        id: Date.now(),
        description: `${reservation.lodge_name} accommodation (${nights} nights)`,
        quantity: String(nights),
        unitPrice: reservation.nightly_rate_ugx === null
          ? ''
          : String(reservation.nightly_rate_ugx),
        chargeMode: 'quantity',
      }],
    })
    setError('')
  }

  const loadSavedDocument = (saved: SalesDocument) => {
    setCategory(saved.category)
    setCottageSource(saved.reservation ? 'reservation' : 'walk-in')
    setInvoice({
      id: saved.id,
      number: saved.number,
      category: saved.category,
      date: saved.document_date,
      dueDate: saved.due_date ?? '',
      customerName: saved.customer_name,
      companyName: saved.company_name,
      customerEmail: saved.customer_email,
      customerPhone: saved.customer_phone,
      service: saved.service,
      location: saved.location,
      lodgeId: saved.lodge ?? undefined,
      reservationId: saved.reservation ?? undefined,
      startDate: saved.start_date ?? '',
      endDate: saved.end_date ?? '',
      note: saved.note,
      bookingDetails: saved.booking_details ?? {},
      kind: saved.document_type,
      paymentMethod: saved.payment_method,
      amountPaid: String(saved.amount_paid_ugx),
      items: saved.items.map((item) => ({
        id: item.id,
        productId: item.product_id ?? undefined,
        description: item.description,
        quantity: String(item.quantity),
        unitPrice: String(item.unit_cost_ugx),
        chargeMode: item.charge_mode ?? 'quantity',
      })),
    })
    setError('')
    setPreviewOpen(true)
  }

  return (
    <div className="invoices-page">
      <section className="invoices-page-heading">
        <div>
          <div className="eyebrow">POINT OF SALE</div>
          <h1>Receipt and invoice</h1>
        </div>
        <button type="button" className="button button-primary invoices-new-document" onClick={startNewInvoice}>
          <FilePlus2 size={16} /> New
        </button>
      </section>
      <div className="invoice-category-tabs" role="tablist" aria-label="Invoice category">
        <button
          type="button"
          role="tab"
          aria-selected={category === 'menu'}
          className={category === 'menu' ? 'active' : ''}
          onClick={() => changeCategory('menu')}
        >
          Menu invoices
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={category === 'cottage'}
          className={category === 'cottage' ? 'active' : ''}
          onClick={() => changeCategory('cottage')}
        >
          Cottage invoices
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={category === 'others'}
          className={category === 'others' ? 'active' : ''}
          onClick={() => changeCategory('others')}
        >
          Others
        </button>
      </div>
      <div className="invoice-workspace">
        <section className="panel invoice-editor" aria-label="Invoice details">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">
                {category === 'menu' ? 'MENU COUNTER SALE' : category === 'cottage' ? 'COTTAGE COUNTER SALE' : 'CAMPING & OTHER ACTIVITIES'}
              </div>
              <h2>
                {category === 'menu'
                  ? 'Fill in menu sale details'
                  : category === 'cottage'
                    ? 'Fill in cottage stay details'
                    : 'Fill in camping or activity details'}
              </h2>
            </div>
            <span className="invoice-number-badge">{invoice.number}</span>
          </div>
          {category === 'cottage' && (
            <section className="invoice-cottage-section" aria-label="Cottage stay">
              <div className="invoice-section-heading">
                <h3>Cottage stay</h3>
                <span>Separate from menu sales</span>
              </div>
              {cottageError && <p className="form-error" role="alert">{cottageError}</p>}
              <div className="invoice-cottage-fields">
                <FormField label="Stay type">
                  <select
                    value={cottageSource}
                    onChange={(event) => {
                      setCottageSource(event.target.value as 'reservation' | 'walk-in')
                      setInvoice(createBlankInvoice('cottage'))
                      setError('')
                    }}
                  >
                    <option value="walk-in">Walk-in cottage stay</option>
                    <option value="reservation">Existing reservation</option>
                  </select>
                </FormField>
                {cottageSource === 'reservation' ? (
                  <FormField label="Reservation">
                    <select
                      value={invoice.reservationId ?? ''}
                      onChange={(event) => selectReservation(event.target.value)}
                      disabled={cottageLoading || reservations.length === 0}
                    >
                      <option value="">
                        {cottageLoading
                          ? 'Loading reservations…'
                          : reservations.length
                            ? 'Select a reservation…'
                            : 'No eligible reservations'}
                      </option>
                      {reservations.map((reservation) => (
                        <option key={reservation.id} value={reservation.id}>
                          {reservation.reference} · {reservation.guest_name} · {reservation.lodge_name} · {reservation.check_in} to {reservation.check_out}
                        </option>
                      ))}
                    </select>
                  </FormField>
                ) : (
                  <FormField label="Cottage">
                    <select
                      value={invoice.lodgeId ?? ''}
                      onChange={(event) => {
                        const lodgeId = Number(event.target.value) || undefined
                        const lodge = lodges.find((entry) => entry.id === lodgeId)
                        mutateInvoice((current) => ({
                          ...current,
                          lodgeId,
                          service: lodge?.name ?? '',
                          items: current.items.map((item, index) => (
                            index === 0 && lodge
                              ? { ...item, description: `${lodge.name} stay` }
                              : item
                          )),
                        }))
                        setError('')
                      }}
                      disabled={cottageLoading || !lodges.some((lodge) => lodge.is_active)}
                    >
                      <option value="">
                        {cottageLoading
                          ? 'Loading cottages…'
                          : lodges.some((lodge) => lodge.is_active)
                            ? 'Select a cottage…'
                            : 'No cottages available'}
                      </option>
                      {lodges.filter((lodge) => lodge.is_active).map((lodge) => (
                        <option key={lodge.id} value={lodge.id}>{lodge.name}</option>
                      ))}
                    </select>
                  </FormField>
                )}
              </div>
              {cottageSource === 'walk-in' && (
                <>
                  <div className="invoice-stay-dates">
                    <FormField label="Check-in">
                      <input
                        type="date"
                        value={invoice.startDate}
                        onChange={(event) => {
                          const startDate = event.target.value
                          const endDate = invoice.endDate
                          const nights = startDate && endDate
                            ? Math.max(1, Math.round(
                                (new Date(`${endDate}T00:00:00`).getTime() -
                                  new Date(`${startDate}T00:00:00`).getTime()) / 86_400_000,
                              ))
                            : 1
                          mutateInvoice((current) => ({
                            ...current,
                            startDate,
                            date: startDate || current.date,
                            items: current.items.map((item, index) => (
                              index === 0 ? { ...item, quantity: String(nights) } : item
                            )),
                          }))
                        }}
                      />
                    </FormField>
                    {category === 'cottage' && (
                      <FormField label="Invoice due date (optional)">
                        <input
                          type="date"
                          value={invoice.dueDate}
                          onChange={(event) => updateInvoice({ dueDate: event.target.value })}
                        />
                      </FormField>
                    )}
                    <FormField label="Check-out">
                      <input
                        type="date"
                        value={invoice.endDate}
                        onChange={(event) => {
                          const endDate = event.target.value
                          const startDate = invoice.startDate
                          const nights = startDate && endDate
                            ? Math.max(1, Math.round(
                                (new Date(`${endDate}T00:00:00`).getTime() -
                                  new Date(`${startDate}T00:00:00`).getTime()) / 86_400_000,
                              ))
                            : 1
                          mutateInvoice((current) => ({
                            ...current,
                            endDate,
                            items: current.items.map((item, index) => (
                              index === 0 ? { ...item, quantity: String(nights) } : item
                            )),
                          }))
                        }}
                      />
                    </FormField>
                  </div>
                  <p className="invoice-inline-notice">Enter the nightly rate as the unit cost; quantity is calculated from the stay dates.</p>
                </>
              )}
            </section>
          )}
          {category === 'others' && (
            <section className="invoice-cottage-section" aria-label="Camping and activity details">
              <div className="invoice-section-heading">
                <h3>Camping or activity booking</h3>
                <span>Category: Others</span>
              </div>
              <div className="invoice-cottage-fields">
                <FormField label="Service category">
                  <select
                    value={String(invoice.bookingDetails.service_category ?? 'Camping')}
                    onChange={(event) => updateInvoice({
                      bookingDetails: { ...invoice.bookingDetails, service_category: event.target.value },
                    })}
                  >
                    <option value="Camping">Camping</option>
                    <option value="Other Activities">Other Activities</option>
                  </select>
                </FormField>
                <FormField label="Number of people">
                  <input
                    type="number"
                    min="0"
                    value={String(invoice.bookingDetails.number_of_people ?? '')}
                    onChange={(event) => updateInvoice({
                      bookingDetails: { ...invoice.bookingDetails, number_of_people: event.target.value },
                    })}
                  />
                </FormField>
                {String(invoice.bookingDetails.service_category ?? 'Camping') === 'Camping' && (
                  <>
                    <div className="invoice-booking-vehicles">
                      <div className="invoice-section-heading">
                        <h3>4x4 vehicles</h3>
                        <button
                          type="button"
                          className="button button-outline button-small"
                          onClick={addVehicle}
                          disabled={bookingVehicles.length >= 20}
                        >
                          <Plus size={14} /> Add vehicle
                        </button>
                      </div>
                      {bookingVehicles.map((vehicle, index) => (
                        <div className="invoice-booking-vehicle" key={`vehicle-${index}`}>
                          <FormField label={`Vehicle ${index + 1} registration / identifier`}>
                            <input
                              value={vehicle.registration_number ?? ''}
                              maxLength={40}
                              onChange={(event) => updateVehicle(index, {
                                registration_number: event.target.value,
                              })}
                              placeholder="Vehicle registration or identifier"
                            />
                          </FormField>
                          <FormField label="Rooftop tent fitted">
                            <select
                              value={vehicle.has_rooftop_tent ? 'yes' : 'no'}
                              onChange={(event) => updateVehicle(index, {
                                has_rooftop_tent: event.target.value === 'yes',
                                rooftop_tents: event.target.value === 'yes'
                                  ? Math.max(1, Number(vehicle.rooftop_tents) || 0)
                                  : 0,
                              })}
                            >
                              <option value="no">No</option>
                              <option value="yes">Yes</option>
                            </select>
                          </FormField>
                          {vehicle.has_rooftop_tent && (
                            <FormField label="Number of rooftop tents">
                              <input
                                type="number"
                                min="1"
                                max="99"
                                step="1"
                                value={String(vehicle.rooftop_tents ?? 1)}
                                onChange={(event) => updateVehicle(index, {
                                  rooftop_tents: event.target.value,
                                })}
                              />
                            </FormField>
                          )}
                          <button
                            type="button"
                            className="button button-outline button-small"
                            onClick={() => removeVehicle(index)}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                      {!bookingVehicles.length && (
                        <p className="invoice-inline-notice">Add each vehicle separately to record its tent details.</p>
                      )}
                    </div>
                  </>
                )}
                <FormField label="Start / arrival date">
                  <input type="date" required value={invoice.startDate}
                    onChange={(event) => updateBookingDate('startDate', event.target.value)}/>
                </FormField>
                <FormField label="End / departure date">
                  <input type="date" required value={invoice.endDate}
                    onChange={(event) => updateBookingDate('endDate', event.target.value)}/>
                </FormField>
                <FormField label="Responsible person">
                  <select
                    value={String(invoice.bookingDetails.responsible_person_id ?? '')}
                    onChange={(event) => {
                      const person = responsiblePeople.find(
                        (entry) => String(entry.id) === event.target.value,
                      )
                      updateInvoice({
                        bookingDetails: {
                          ...invoice.bookingDetails,
                          responsible_person_id: person?.id ?? '',
                          responsible_person_name: person?.name ?? '',
                        },
                      })
                    }}
                    disabled={responsiblePeopleLoading || responsiblePeople.length === 0}
                  >
                    <option value="">
                      {responsiblePeopleLoading
                        ? 'Loading staff…'
                        : responsiblePeople.length
                          ? 'Select staff member (optional)…'
                          : 'No active staff available'}
                    </option>
                    {responsiblePeople.map((person) => (
                      <option key={person.id} value={person.id}>{person.name}</option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Camping equipment / services">
                  <input value={String(invoice.bookingDetails.equipment ?? '')}
                    onChange={(event) => updateInvoice({ bookingDetails: { ...invoice.bookingDetails, equipment: event.target.value } })}
                    placeholder="Equipment or additional services"/>
                </FormField>
                <FormField label="Special instructions">
                  <input value={String(invoice.bookingDetails.special_instructions ?? '')}
                    onChange={(event) => updateInvoice({ bookingDetails: { ...invoice.bookingDetails, special_instructions: event.target.value } })}
                    placeholder="Customer requests"/>
                </FormField>
              </div>
              {responsiblePeopleError && (
                <p className="form-error" role="alert">
                  Staff list unavailable: {responsiblePeopleError}
                </p>
              )}
              {invoice.startDate && invoice.endDate && invoice.endDate > invoice.startDate && (
                <p className="invoice-inline-notice">
                  Booking duration: {bookingNights(invoice.startDate, invoice.endDate)} night(s).
                </p>
              )}
            </section>
          )}
          <div className="invoice-form-grid">
            <FormField label="Document type">
              <select
                value={invoice.kind}
                onChange={(event) => {
                  updateInvoice({ kind: event.target.value as Invoice['kind'] })
                  setError('')
                }}
              >
                <option value="invoice">Invoice</option>
                <option value="receipt">Receipt (payment received)</option>
              </select>
            </FormField>
            <FormField label="Date">
              <input
                type="date"
                value={invoice.date}
                onChange={(event) => updateInvoice({ date: event.target.value })}
                disabled={category === 'cottage' && cottageSource === 'reservation'}
              />
            </FormField>
            <FormField label="Customer name">
              <input
                value={invoice.customerName}
                maxLength={120}
                onChange={(event) => updateInvoice({ customerName: event.target.value })}
                placeholder="Walk-in customer"
              />
            </FormField>
            <FormField label="Company name (optional)">
              <input
                value={invoice.companyName}
                maxLength={160}
                onChange={(event) => updateInvoice({ companyName: event.target.value })}
                placeholder="Optional"
              />
            </FormField>
            <FormField label="Location">
              <input
                value={invoice.location}
                maxLength={120}
                onChange={(event) => updateInvoice({ location: event.target.value })}
                placeholder="Fort Portal"
              />
            </FormField>
            <FormField label="Phone number">
              <input
                type="tel"
                value={invoice.customerPhone}
                maxLength={40}
                onChange={(event) => updateInvoice({ customerPhone: event.target.value })}
                placeholder="Optional"
              />
            </FormField>
            <FormField label="Email">
              <input
                type="email"
                value={invoice.customerEmail}
                maxLength={254}
                onChange={(event) => updateInvoice({ customerEmail: event.target.value })}
                placeholder="Optional"
              />
            </FormField>
            <FormField label="Service" className="invoice-service-field">
              <input
                value={invoice.service}
                maxLength={160}
                onChange={(event) => updateInvoice({ service: event.target.value })}
                placeholder="e.g. Group dinner party"
              />
            </FormField>
          </div>

          <div className="invoice-section-heading">
            <h3>Items</h3>
            <span>{invoice.items.length} line{invoice.items.length === 1 ? '' : 's'} · Quantity × rate = total</span>
          </div>
          <div className="invoice-product-add">
            {category === 'menu' && (
              <>
                <select
                  aria-label="Choose a menu item"
                  value={productId}
                  onChange={(event) => setProductId(event.target.value)}
                  disabled={productsLoading || !products.length}
                >
                  <option value="">
                    {productsLoading ? 'Loading menu items…' : products.length ? 'Add menu item…' : 'No menu items available'}
                  </option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} · {formatUGX(product.price_ugx)}
                    </option>
                  ))}
                </select>
                <button type="button" className="button button-outline button-small" disabled={!productId} onClick={addProduct}>
                  <Plus size={14} /> Add menu item
                </button>
              </>
            )}
            <button type="button" className="button button-outline button-small invoice-add-custom-item" onClick={addCustomItem}>
              <Plus size={14} /> Add custom item
            </button>
          </div>
          {category === 'menu' && productsError && (
            <div className="invoice-inline-notice" role="status">
              Menu items could not be loaded ({productsError}). You can still add custom items.
              <button
                type="button"
                onClick={() => {
                  setProductsError('')
                  setProductsLoading(true)
                  api.products(token).then((rows) => {
                    setProducts(rows.filter((product) => product.is_available))
                  }).catch((requestError: unknown) => {
                    setProductsError(requestError instanceof Error ? requestError.message : 'Could not load menu items.')
                  }).finally(() => setProductsLoading(false))
                }}
              >
                Retry
              </button>
            </div>
          )}
          <div
            className={`invoice-line-list${category === 'others' ? ' invoice-line-list-others' : ''}`}
            role="table"
            aria-label="Invoice line items"
          >
            <div className="invoice-line invoice-line-header" role="row">
              <span role="columnheader">Description</span>
              {category === 'others' && <span role="columnheader">Charge mode</span>}
              <span role="columnheader">{category === 'others' ? 'Qty / nights' : 'Qty'}</span>
              <span role="columnheader">{category === 'others' ? 'Rate / charge (UGX)' : 'Unit cost (UGX)'}</span>
              <span role="columnheader">Total</span>
              <span className="sr-only" role="columnheader">Actions</span>
            </div>
            {invoice.items.map((item) => (
              <div
                className={`invoice-line${category === 'others' ? ' invoice-line-others' : ''}`}
                key={item.id}
                role="row"
              >
                <div role="cell">
                  <FormField label="Description">
                    <input
                      value={item.description}
                      maxLength={160}
                      onChange={(event) => updateItem(item.id, { description: event.target.value })}
                      placeholder="Item or service"
                    />
                  </FormField>
                </div>
                {category === 'others' && (
                  <div role="cell">
                    <FormField label="Charge mode">
                      <select
                        value={item.chargeMode}
                        onChange={(event) => {
                          const chargeMode = event.target.value as InvoiceItem['chargeMode']
                          updateItem(item.id, {
                            chargeMode,
                            quantity: chargeMode === 'one_time'
                              ? '1'
                              : chargeMode === 'days_nights'
                                ? String(bookingNights(invoice.startDate, invoice.endDate))
                                : item.quantity,
                          })
                        }}
                      >
                        <option value="quantity">Quantity</option>
                        <option value="days_nights">Days / Nights</option>
                        <option value="one_time">One-time</option>
                      </select>
                    </FormField>
                  </div>
                )}
                <div role="cell">
                  <FormField label={category === 'others' ? 'Qty / nights' : 'Qty'}>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={item.quantity}
                      onChange={(event) => updateItem(item.id, { quantity: event.target.value })}
                      disabled={item.chargeMode === 'one_time'}
                    />
                  </FormField>
                </div>
                <div role="cell">
                  <FormField label={category === 'others' ? 'Rate / charge (UGX)' : 'Unit cost (UGX)'}>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={item.unitPrice}
                      onChange={(event) => updateItem(item.id, { unitPrice: event.target.value })}
                      placeholder="0"
                    />
                  </FormField>
                </div>
                <strong role="cell" className="invoice-line-total">
                  {formatUGX((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0))}
                </strong>
                <div role="cell">
                  <button
                    type="button"
                    className="icon-button invoice-remove-item"
                    aria-label={`Remove ${item.description || 'invoice item'}`}
                    disabled={invoice.items.length === 1}
                    onClick={() => mutateInvoice((current) => ({
                      ...current,
                      items: current.items.filter((line) => line.id !== item.id),
                    }))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="invoice-form-grid">
            <FormField label="Payment method">
              <select
                value={invoice.paymentMethod}
                onChange={(event) => updateInvoice({ paymentMethod: event.target.value as PaymentMethod })}
              >
                {paymentMethods.map((method) => (
                  <option key={method.value} value={method.value}>{method.label}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Amount paid (UGX)">
              <input
                type="number"
                min="0"
                step="1"
                value={invoice.amountPaid}
                onChange={(event) => {
                  updateInvoice({ amountPaid: event.target.value })
                  setError('')
                }}
              />
            </FormField>
            {category === 'others' && paid > 0 && (
              <>
                <FormField label="Payment received date">
                  <input
                    type="date"
                    value={String(invoice.bookingDetails.payment_received_date ?? '')}
                    onChange={(event) => updateInvoice({
                      bookingDetails: {
                        ...invoice.bookingDetails,
                        payment_received_date: event.target.value,
                      },
                    })}
                  />
                </FormField>
                <FormField label="Payment reference (optional)">
                  <input
                    maxLength={100}
                    value={String(invoice.bookingDetails.payment_reference ?? '')}
                    onChange={(event) => updateInvoice({
                      bookingDetails: {
                        ...invoice.bookingDetails,
                        payment_reference: event.target.value,
                      },
                    })}
                    placeholder="Mobile money or bank reference"
                  />
                </FormField>
              </>
            )}
            <FormField label="Note" className="invoice-note-field">
              <textarea
                rows={2}
                maxLength={500}
                value={invoice.note}
                onChange={(event) => updateInvoice({ note: event.target.value })}
                placeholder="Optional note for the customer"
              />
            </FormField>
          </div>
          <div className="invoice-total-card">
            <span>Balance due <strong>{formatUGX(Math.max(0, total - paid))}</strong></span>
            <span>Total <strong>{formatUGX(total)}</strong></span>
          </div>
          {invoice.kind === 'receipt' && paid < 1 && (
            <p className="invoice-inline-notice">Enter the payment received before issuing a receipt.</p>
          )}
          {invoice.kind === 'invoice' && enteredItems.length === 0 && (
            <p className="invoice-inline-notice">
              This empty invoice can be saved as a zero-value accounting record.
            </p>
          )}
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="invoice-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() => void saveToLedger()}
              disabled={saving || Boolean(invoice.id)}
            >
              {saving ? 'Saving…' : invoice.id ? 'Saved to ledger' : 'Save to ledger'}
            </button>
            <button type="button" className="button button-outline" onClick={() => setPreviewOpen(true)}>
              <Eye size={16} /> Preview
            </button>
            <button type="button" className="button button-outline" onClick={download}>
              <Download size={16} /> Download PDF
            </button>
            <button type="button" className="button button-outline" onClick={() => void share()}>
              <Share2 size={16} /> Share
            </button>
            <button
              type="button"
              className="button button-danger invoice-reset"
              onClick={() => setClearItemsOpen(true)}
            >
              <Trash2 size={15} /> Clear items
            </button>
          </div>
          <p className="invoice-save-note">
            Save records this document in the {category} ledger. Any amount entered as paid is posted to cash finance, but is not verified or added to the Payment Receipts ledger. Download saves a PDF copy, and Share attaches the PDF when supported.
          </p>
        </section>
      </div>
      <section className="panel invoice-ledger" aria-label={`${category} invoice ledger`}>
        <div className="panel-heading">
          <div>
            <div className="eyebrow">{category === 'menu' ? 'MENU SALES' : 'COTTAGE STAYS'}</div>
            <h2>{category === 'menu' ? 'Menu invoice ledger' : 'Cottage invoice ledger'}</h2>
          </div>
          <span className="invoice-ledger-count">{ledgerCountLabel}</span>
        </div>
        {ledgerError && (
          <div className="invoice-ledger-error" role="alert">
            <span>{ledgerError}</span>
            <button type="button" className="button button-outline button-small" onClick={() => setLedgerRefresh((value) => value + 1)}>
              Retry
            </button>
          </div>
        )}
        {ledgerActionError && !deletingDocument && (
          <div className="invoice-ledger-error" role="alert">
            <span>{ledgerActionError}</span>
          </div>
        )}
        {ledgerLoading ? (
          <p className="invoice-ledger-empty">Loading {category} documents…</p>
        ) : ledger.length ? (
          <div className="invoice-ledger-list">
            {ledger.map((saved) => (
              <article className="invoice-ledger-row" key={saved.id}>
                <div className="invoice-ledger-main">
                  <strong>{saved.number}</strong>
                  <span>{saved.document_type === 'invoice' ? 'Invoice' : 'Receipt'} · {saved.customer_name || 'Walk-in customer'}</span>
                  {saved.company_name && <small>{saved.company_name}</small>}
                  <small>
                    {formatInvoiceDate(saved.document_date)}
                    {saved.category === 'cottage' && saved.lodge_name
                      ? ` · ${saved.lodge_name}`
                      : ''}
                    {saved.reservation_reference ? ` · ${saved.reservation_reference}` : ''}
                  </small>
                </div>
                <div className="invoice-ledger-amounts">
                  <strong>{formatUGX(saved.total_ugx)}</strong>
                  <small>Paid {formatUGX(saved.amount_paid_ugx)} · Due {formatUGX(saved.balance_ugx)}</small>
                </div>
                {['cottage', 'others'].includes(saved.category) && saved.document_type === 'invoice' && (
                  <div className={`invoice-email-status invoice-email-status-${saved.invoice_email_status || 'pending'}`}>
                    <span>
                      {saved.category === 'others' ? 'Booking confirmation' : 'Invoice'} email: {saved.invoice_email_status === 'sent'
                        ? 'Sent'
                        : saved.invoice_email_status === 'failed'
                          ? 'Failed'
                          : 'Pending'}
                      {saved.invoice_email_recipient ? ` · ${saved.invoice_email_recipient}` : ''}
                    </span>
                    {saved.invoice_email_sent_at && (
                      <small>Sent {new Date(saved.invoice_email_sent_at).toLocaleString()}</small>
                    )}
                    {saved.invoice_email_last_attempt_at && saved.invoice_email_status !== 'sent' && (
                      <small>Last attempt {new Date(saved.invoice_email_last_attempt_at).toLocaleString()}</small>
                    )}
                    {saved.invoice_email_error && <small>{saved.invoice_email_error}</small>}
                  </div>
                )}
                <div className="invoice-ledger-actions">
                  <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => loadSavedDocument(saved)}
                  >
                    <Eye size={14} /> Open
                  </button>
                  {['cottage', 'others'].includes(saved.category) &&
                    saved.document_type === 'invoice' &&
                    ['', 'pending', 'sent', 'failed'].includes(saved.invoice_email_status) && (
                      <button
                        type="button"
                        className="button button-outline button-small"
                        disabled={resendingInvoiceId === saved.id}
                        onClick={() => void resendInvoiceEmail(saved.id)}
                      >
                        {resendingInvoiceId === saved.id ? 'Sending…' : 'Resend Email'}
                      </button>
                    )}
                  <button
                    type="button"
                    className="button button-danger button-small"
                    disabled={deletingDocumentId !== null}
                    onClick={() => {
                      setLedgerActionError('')
                      setDeletingDocument(saved)
                    }}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="invoice-ledger-empty">
            {ledgerError ? 'The ledger could not be loaded.' : `No ${category} invoices or receipts have been saved yet.`}
          </p>
        )}
        {ledgerResult?.key === ledgerKey && (ledgerResult.response?.next || ledgerResult.response?.previous) && (
          <div className="invoice-ledger-pagination">
            <button
              type="button"
              className="button button-outline button-small"
              disabled={!ledgerResult.response.previous}
              onClick={() => setLedgerPage((page) => Math.max(1, page - 1))}
            >
              Previous
            </button>
            <span>Page {ledgerPage}</span>
            <button
              type="button"
              className="button button-outline button-small"
              disabled={!ledgerResult.response.next}
              onClick={() => setLedgerPage((page) => page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
      {deletingDocument && (
        <Modal
          title="Delete saved invoice?"
          subtitle={`This permanently deletes ${deletingDocument.number} and its linked reservation or order, payments, receipts, reviews, and delivery records. Posted accounting and inventory history is retained for audit and reversed where needed.`}
          onClose={() => {
            if (deletingDocumentId !== deletingDocument.id) setDeletingDocument(null)
          }}
        >
          {ledgerActionError && (
            <div className="form-error" role="alert">{ledgerActionError}</div>
          )}
          <div className="invoice-clear-actions">
            <button
              type="button"
              className="button button-outline"
              disabled={deletingDocumentId === deletingDocument.id}
              onClick={() => setDeletingDocument(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button button-danger"
              disabled={deletingDocumentId === deletingDocument.id}
              onClick={() => void deleteSavedDocument()}
            >
              <Trash2 size={15} />
              {deletingDocumentId === deletingDocument.id ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </Modal>
      )}
      {clearItemsOpen && (
        <Modal
          title="Clear invoice items?"
          subtitle="This clears the current line items and resets the amount paid. An empty invoice can still be saved as a zero-value accounting record."
          onClose={() => setClearItemsOpen(false)}
        >
          <div className="invoice-clear-actions">
            <button type="button" className="button button-outline" onClick={() => setClearItemsOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="button button-danger"
              onClick={() => {
                mutateInvoice((current) => ({
                  ...current,
                  amountPaid: '0',
                  items: [],
                }))
                setError('')
                setClearItemsOpen(false)
              }}
            >
              <Trash2 size={15} /> Clear items
            </button>
          </div>
        </Modal>
      )}
      {previewOpen && (
        <Modal
          className="invoice-preview-modal"
          title={`${invoice.kind === 'invoice' ? 'Invoice' : 'Receipt'} preview`}
          subtitle="Preview reflects the current form details."
          onClose={() => setPreviewOpen(false)}
        >
          <div className="invoice-preview-document">
            <div id="invoice-print-area">
              <InvoiceDocument invoice={invoice} logoUrl={invoiceLogoPath} />
            </div>
          </div>
          <div className="invoice-preview-modal-actions">
            <button type="button" className="button button-primary" onClick={print}>
              <Printer size={16} /> Print now
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
