import { useEffect, useMemo, useState } from 'react'
import { Search, ShieldAlert, Trash2, UsersRound, X } from 'lucide-react'
import { api } from '../api'
import type {
  CustomerDetails,
  CustomerDirectoryRow,
  CustomerErasureResult,
} from '../types'
import './CustomersPage.css'

type CustomerSection = 'accounts' | 'guests'

const numberFormat = new Intl.NumberFormat()

export function CustomersPage({
  token,
  isSuperuser,
}: {
  token: string
  isSuperuser: boolean
}) {
  const [section, setSection] = useState<CustomerSection>('accounts')
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [refreshKey, setRefreshKey] = useState(0)
  const [rows, setRows] = useState<CustomerDirectoryRow[]>([])
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<CustomerDirectoryRow | null>(null)
  const [details, setDetails] = useState<CustomerDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [eraseOpen, setEraseOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [eraseLoading, setEraseLoading] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim())
      setPage(1)
      setSelected(null)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [queryInput])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.customerDirectory(token, section, query, page)
      .then((response) => {
        if (!active) return
        setRows(response.results)
        setTotal(response.count)
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setRows([])
        setTotal(0)
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load customer records.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [page, query, refreshKey, section, token])

  useEffect(() => {
    if (!selected) {
      setDetails(null)
      setDetailError('')
      return
    }
    let active = true
    setDetailLoading(true)
    setDetails(null)
    setDetailError('')
    const request = selected.kind === 'account'
      ? api.customerAccountDetails(token, Number(selected.id))
      : api.guestCustomerDetails(token, selected.email)
    request
      .then((result) => {
        if (active) setDetails(result)
      })
      .catch((requestError: unknown) => {
        if (active) {
          setDetailError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load this customer’s details.',
          )
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false)
      })
    return () => {
      active = false
    }
  }, [selected, token])

  const totalPages = Math.max(1, Math.ceil(total / 20))
  const expectedConfirmation = selected?.email || 'DELETE'
  const canErase = isSuperuser
    && Boolean(selected)
    && confirmation.trim().toLowerCase() === expectedConfirmation.toLowerCase()

  const selectSection = (nextSection: CustomerSection) => {
    setSection(nextSection)
    setPage(1)
    setSelected(null)
    setNotice('')
  }

  const closeEraseDialog = () => {
    if (eraseLoading) return
    setEraseOpen(false)
    setConfirmation('')
  }

  const eraseCustomer = async () => {
    if (!selected || !canErase) return
    setEraseLoading(true)
    setError('')
    try {
      const result: CustomerErasureResult = await api.eraseCustomer(token, {
        email: selected.email,
        ...(selected.kind === 'account' ? { profile_id: Number(selected.id) } : {}),
        confirmation,
      })
      setSelected(null)
      setDetails(null)
      setEraseOpen(false)
      setConfirmation('')
      setNotice(erasureMessage(result))
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Customer data could not be erased.',
      )
    } finally {
      setEraseLoading(false)
    }
  }

  const rangeLabel = useMemo(() => {
    const start = total === 0 ? 0 : (page - 1) * 20 + 1
    const end = Math.min(page * 20, total)
    return `${numberFormat.format(start)}–${numberFormat.format(end)} of ${numberFormat.format(total)}`
  }, [page, total])

  return (
    <main className="customers-page">
      <header className="customers-heading">
        <div>
          <span className="customers-eyebrow">CUSTOMER MANAGEMENT</span>
          <h1>Customers</h1>
          <p>Review account details, guest records, and customer history.</p>
        </div>
        <div className="customers-total">
          <UsersRound size={18} />
          <span>{numberFormat.format(total)} {section === 'accounts' ? 'accounts' : 'guest contacts'}</span>
        </div>
      </header>

      <div className="customers-toolbar">
        <div className="customers-tabs" role="tablist" aria-label="Customer record type">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'accounts'}
            className={section === 'accounts' ? 'is-selected' : ''}
            onClick={() => selectSection('accounts')}
          >
            Registered accounts
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'guests'}
            className={section === 'guests' ? 'is-selected' : ''}
            onClick={() => selectSection('guests')}
          >
            Guest contacts
          </button>
        </div>
        <label className="customers-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder="Search name, email, username or phone"
            aria-label="Search customers"
          />
          {queryInput && (
            <button type="button" aria-label="Clear search" onClick={() => setQueryInput('')}>
              <X size={15} />
            </button>
          )}
        </label>
      </div>

      {notice && <div className="customers-notice" role="status">{notice}</div>}
      {error && <div className="customers-error" role="alert">{error}</div>}

      <section className="customers-list-panel" aria-label="Customer list">
        {loading ? (
          <p className="customers-empty">Loading customer records…</p>
        ) : rows.length ? (
          <>
            <div className="customers-table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Email</th>
                    <th>Username</th>
                    <th>Phone</th>
                    <th>Orders</th>
                    <th>Reservations</th>
                    <th>Last activity</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={`${row.kind}-${row.id}`}
                      className={selected?.id === row.id && selected.kind === row.kind ? 'is-active' : ''}
                    >
                      <td>
                        <button className="customer-select" type="button" onClick={() => setSelected(row)}>
                          <span className="customer-avatar">
                            {(row.full_name || row.email).slice(0, 1).toUpperCase()}
                          </span>
                          <span>
                            <strong>{row.full_name || 'Name not provided'}</strong>
                            <small>
                              {row.kind === 'account'
                                ? row.is_active ? 'Registered account' : 'Inactive account'
                                : 'Guest contact'}
                            </small>
                          </span>
                        </button>
                      </td>
                      <td>{row.email || '—'}</td>
                      <td>{row.username || '—'}</td>
                      <td>{row.phone || '—'}</td>
                      <td>{numberFormat.format(row.counts.orders)}</td>
                      <td>{numberFormat.format(row.counts.reservations)}</td>
                      <td>{dateTime(row.last_activity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="customers-pagination">
              <span>{rangeLabel}</span>
              <div>
                <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                  Previous
                </button>
                <span>Page {page} of {totalPages}</span>
                <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <p className="customers-empty">
            {query ? 'No matching customers found.' : section === 'accounts'
              ? 'No registered customer accounts yet.'
              : 'No guest contacts with an email address yet.'}
          </p>
        )}
      </section>

      {selected && (
        <section className="customer-detail-panel" aria-label="Customer details">
          <div className="customer-detail-heading">
            <div>
              <span className="customers-eyebrow">
                {selected.kind === 'account' ? 'REGISTERED CUSTOMER' : 'GUEST CONTACT'}
              </span>
              <h2>{selected.full_name || selected.email}</h2>
              <p>{selected.email || 'No email address on the account'}</p>
            </div>
            <div className="customer-detail-actions">
              {isSuperuser && (
                <button
                  type="button"
                  className="customer-erase-button"
                  onClick={() => {
                    setConfirmation('')
                    setEraseOpen(true)
                  }}
                  disabled={detailLoading}
                >
                  <Trash2 size={15} />
                  Erase customer data
                </button>
              )}
              <button type="button" className="customer-close-button" aria-label="Close customer details" onClick={() => setSelected(null)}>
                <X size={18} />
              </button>
            </div>
          </div>
          {detailError && <div className="customers-error" role="alert">{detailError}</div>}
          {detailLoading ? (
            <p className="customers-empty">Loading customer history…</p>
          ) : details ? (
            <CustomerDetail details={details} />
          ) : null}
        </section>
      )}

      {eraseOpen && selected && (
        <div className="customer-erase-backdrop">
          <section
            className="customer-erase-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-erase-title"
          >
            <div className="customer-erase-icon"><ShieldAlert size={22} /></div>
            <h2 id="customer-erase-title">Erase customer data?</h2>
            <p>
              This permanently removes the account (if registered), reviews, chat history,
              support tickets, and service inquiries. Orders, reservations, and financial
              documents are retained with customer details anonymized where possible.
            </p>
            <p className="customer-erase-warning">
              Existing payment receipt PDFs may be retained for accounting and can still
              contain the original contact details. This action cannot be undone.
            </p>
            <label>
              Type <strong>{expectedConfirmation}</strong> to confirm
              <input
                autoFocus
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="off"
              />
            </label>
            <div className="customer-erase-actions">
              <button type="button" className="customer-cancel-button" onClick={closeEraseDialog} disabled={eraseLoading}>
                Cancel
              </button>
              <button type="button" className="customer-confirm-erase" onClick={() => void eraseCustomer()} disabled={!canErase || eraseLoading}>
                {eraseLoading ? 'Erasing…' : 'Erase permanently'}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

function CustomerDetail({ details }: { details: CustomerDetails }) {
  const { customer } = details
  return (
    <div className="customer-detail-content">
      <section className="customer-info-grid">
        <InfoField label="Full name" value={customer.full_name} />
        <InfoField label="Email" value={customer.email} />
        <InfoField label="Phone" value={customer.phone} />
        <InfoField label="Username" value={customer.account?.username} />
        <InfoField label="Account status" value={customer.account ? customer.account.is_active ? 'Active' : 'Inactive' : 'Guest'} />
        <InfoField label="Joined" value={dateTime(customer.account?.date_joined)} />
        <InfoField label="Last sign-in" value={dateTime(customer.account?.last_login)} />
        <InfoField label="Last activity" value={dateTime(customer.activity.last_activity)} />
      </section>

      <section className="customer-history-section">
        <SectionHeading title="Orders" count={details.orders.length} />
        {details.orders.length ? details.orders.map((order) => (
          <article className="customer-history-card" key={`order-${order.id}`}>
            <div className="customer-history-title">
              <strong>{order.number}</strong>
              <span>{order.status.replaceAll('_', ' ')}</span>
              <b>{money(order.total_ugx)}</b>
            </div>
            <p>{order.order_type.replaceAll('_', ' ')} · {order.location} · {dateTime(order.created_at)}</p>
            <div className="customer-history-items">
              {order.items.map((item, index) => (
                <div key={`${item.product_name}-${index}`}>
                  <span>{item.quantity} × {item.product_name}</span>
                  <strong>{money(item.line_total_ugx)}</strong>
                </div>
              ))}
            </div>
            {order.note && <p className="customer-record-note">Note: {order.note}</p>}
            <p className="customer-record-meta">
              Payment: {order.payment_status} · {order.payment_method}
              {order.payments.length ? ` · ${order.payments.length} payment record(s)` : ''}
            </p>
          </article>
        )) : <EmptyHistory />}
      </section>

      <section className="customer-history-section">
        <SectionHeading title="Cottage reservations" count={details.reservations.length} />
        {details.reservations.length ? details.reservations.map((reservation) => (
          <article className="customer-history-card" key={`reservation-${reservation.id}`}>
            <div className="customer-history-title">
              <strong>{reservation.reference} · {reservation.lodge}</strong>
              <span>{reservation.status.replaceAll('_', ' ')}</span>
              <b>{money(reservation.total_due_ugx)}</b>
            </div>
            <p>{reservation.check_in} to {reservation.check_out} · {reservation.adults} adult(s), {reservation.children} child(ren)</p>
            {reservation.occasion && <p className="customer-record-note">{reservation.occasion}</p>}
            {reservation.note && <p className="customer-record-note">{reservation.note}</p>}
          </article>
        )) : <EmptyHistory />}
      </section>

      <section className="customer-history-section">
        <SectionHeading title="Reviews" count={details.reviews.length} />
        {details.reviews.length ? details.reviews.map((review) => (
          <article className="customer-history-card" key={`review-${review.id}`}>
            <div className="customer-history-title">
              <strong>{review.target_name}</strong>
              <span>{review.target_type}</span>
              <b>{review.rating}/5</b>
            </div>
            <p>{review.comment}</p>
            <p className="customer-record-meta">{dateTime(review.created_at)}</p>
          </article>
        )) : <EmptyHistory />}
      </section>

      <section className="customer-history-section">
        <SectionHeading
          title="Communications"
          count={
            details.communications.chats.length
            + details.communications.support_tickets.length
            + details.communications.service_inquiries.length
          }
        />
        {details.communications.chats.map((chat, index) => (
          <article className="customer-history-card" key={`chat-${index}`}>
            <strong>Chat · {chat.guest_name}</strong>
            {chat.messages.map((message, messageIndex) => (
              <p className="customer-message" key={`message-${messageIndex}`}>
                <span>{message.sender} · {dateTime(message.created_at)}</span>
                {message.body}
              </p>
            ))}
          </article>
        ))}
        {details.communications.support_tickets.map((ticket, index) => (
          <article className="customer-history-card" key={`ticket-${index}`}>
            <div className="customer-history-title">
              <strong>Support · {ticket.subject}</strong>
              <span>{dateTime(ticket.created_at)}</span>
            </div>
            <p>{ticket.message}</p>
          </article>
        ))}
        {details.communications.service_inquiries.map((inquiry, index) => (
          <article className="customer-history-card" key={`inquiry-${index}`}>
            <div className="customer-history-title">
              <strong>{inquiry.service_type.replaceAll('-', ' ')}</strong>
              <span>{dateTime(inquiry.created_at)}</span>
            </div>
            <p>{inquiry.message}</p>
          </article>
        ))}
        {!details.communications.chats.length
          && !details.communications.support_tickets.length
          && !details.communications.service_inquiries.length
          && <EmptyHistory />}
      </section>

      <section className="customer-history-section">
        <SectionHeading title="Invoices and receipts" count={details.sales_documents.length} />
        {details.sales_documents.length ? details.sales_documents.map((document) => (
          <article className="customer-history-card customer-document-row" key={document.number}>
            <strong>{document.number}</strong>
            <span>{document.category} {document.document_type}</span>
            <span>{document.document_date}</span>
            <b>{money(document.total_ugx)}</b>
          </article>
        )) : <EmptyHistory />}
      </section>

      {details.analytics_sessions.length > 0 && (
        <section className="customer-history-section">
          <SectionHeading title="Website activity" count={details.analytics_sessions.length} />
          <div className="customer-activity-list">
            {details.analytics_sessions.map((session, index) => (
              <div key={`${session.started_at}-${index}`}>
                <span>{session.current_path || '/'}</span>
                <span>{session.device_type}</span>
                <span>Last seen {dateTime(session.last_seen_at)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function InfoField({ label, value }: { label: string; value?: string | null }) {
  return <div><span>{label}</span><strong>{value || '—'}</strong></div>
}

function SectionHeading({ title, count }: { title: string; count: number }) {
  return <h3 className="customer-section-heading">{title}<span>{numberFormat.format(count)}</span></h3>
}

function EmptyHistory() {
  return <p className="customer-history-empty">No records found.</p>
}

function dateTime(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

function money(value: number) {
  return `UGX ${numberFormat.format(value)}`
}

function erasureMessage(result: CustomerErasureResult) {
  const { records } = result
  return `Customer data erased. Removed ${records.reviews_deleted} reviews, ${records.chats_deleted} chat records, ${records.support_tickets_deleted} support tickets, and ${records.service_inquiries_deleted} service inquiries; anonymized ${records.orders_anonymized} orders, ${records.reservations_anonymized} reservations, and ${records.sales_documents_anonymized} financial documents.`
}
