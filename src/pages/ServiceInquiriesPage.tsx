import { useEffect, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Inbox,
  RefreshCw,
} from 'lucide-react'
import { ApiError, api } from '../api'
import type {
  Paginated,
  ServiceInquiry,
  ServiceInquiryType,
} from '../types'
import {
  ErrorState,
  LoadingState,
  PageHeading,
} from '../components/ui'
import { formatDateTime } from '../utils'
import './ServiceInquiriesPage.css'

const serviceTypes: Array<{ value: ServiceInquiryType; label: string }> = [
  { value: 'art-crafts', label: 'Art & Crafts' },
  { value: 'night-camping', label: 'Night Camping' },
  { value: 'outside-catering', label: 'Outside Catering' },
  { value: 'fort-portal-tours', label: 'Fort Portal Tours' },
]

export function ServiceInquiriesPage({ token }: { token: string }) {
  const [page, setPage] = useState(1)
  const [serviceType, setServiceType] = useState<ServiceInquiryType | ''>('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [result, setResult] = useState<{
    key: string
    data?: Paginated<ServiceInquiry>
    error?: string
  } | null>(null)
  const requestKey = `${token}:${page}:${serviceType}:${refreshKey}`
  const data = result?.key === requestKey ? result.data : undefined
  const error = result?.key === requestKey ? result.error ?? '' : ''
  const loading = result?.key !== requestKey

  useEffect(() => {
    let active = true
    api.serviceInquiries(token, page, serviceType || undefined)
      .then((response) => {
        if (active) setResult({ key: requestKey, data: response })
      })
      .catch((requestError: unknown) => {
        if (!active) return
        setResult({
          key: requestKey,
          error:
            requestError instanceof ApiError
              ? requestError.message
              : requestError instanceof Error
                ? requestError.message
                : 'Could not load service inquiries.',
        })
      })
    return () => {
      active = false
    }
  }, [page, refreshKey, requestKey, serviceType, token])

  const inquiries = data?.results ?? []
  const pageCount = Math.max(1, Math.ceil((data?.count ?? 0) / 20))

  return (
    <div className="service-inquiries-page">
      <PageHeading
        eyebrow="GUEST SERVICES"
        title="Service Inquiries"
        description="Review guest inquiries about Kalitusi services."
        action={
          <button
            type="button"
            className="button button-outline"
            disabled={loading}
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </button>
        }
      />
      <section className="service-inquiries-toolbar" aria-label="Inquiry filters">
        <div className="service-inquiries-toolbar-copy">
          <span className="service-inquiries-toolbar-icon">
            <Filter size={17} aria-hidden="true" />
          </span>
          <div>
            <strong>Find inquiries</strong>
            <span>Filter the inbox by guest service.</span>
          </div>
        </div>
        <label className="service-inquiries-filter">
          <span>Filter by service</span>
          <span className="service-inquiries-select-wrap">
            <select
              value={serviceType}
              onChange={(event) => {
                setServiceType(event.target.value as ServiceInquiryType | '')
                setPage(1)
              }}
            >
              <option value="">All services</option>
              {serviceTypes.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <div className="service-inquiries-total" aria-live="polite">
          <strong>{loading ? '—' : data?.count ?? 0}</strong>
          <span>Total inquiries</span>
        </div>
      </section>
      {error ? (
        <ErrorState
          message={error}
          retry={() => setRefreshKey((value) => value + 1)}
        />
      ) : loading ? (
        <section className="service-inquiries-results panel">
          <LoadingState label="Loading service inquiries…" />
        </section>
      ) : inquiries.length === 0 ? (
        <section className="service-inquiries-empty panel" role="status">
          <span className="service-inquiries-empty-icon">
            <Inbox size={25} aria-hidden="true" />
          </span>
          <span className="service-inquiries-empty-eyebrow">INBOX CLEAR</span>
          <h2>
            {serviceType
              ? `No ${serviceTypes.find((option) => option.value === serviceType)?.label} inquiries yet`
              : 'No service inquiries yet'}
          </h2>
          <p>
            Guest inquiries submitted from the service pages will appear here.
            New messages are ready for your team to review as they come in.
          </p>
          <div className="service-inquiries-service-list" aria-label="Services covered">
            {serviceTypes.map((option) => (
              <span key={option.value}>{option.label}</span>
            ))}
          </div>
        </section>
      ) : (
        <section className="service-inquiries-results panel">
          <div className="service-inquiries-results-heading">
            <div>
              <h2>Guest messages</h2>
              <p>Contact details and questions from your service pages.</p>
            </div>
            <span className="service-inquiries-results-count">
              {data?.count ?? 0} {data?.count === 1 ? 'inquiry' : 'inquiries'}
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table service-inquiries-table">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Service</th>
                  <th>Guest</th>
                  <th>Inquiry</th>
                </tr>
              </thead>
              <tbody>
                {inquiries.map((inquiry) => (
                  <tr key={inquiry.id}>
                    <td>{formatDateTime(inquiry.created_at)}</td>
                    <td>
                      <span className="service-inquiries-service-tag">
                        {inquiry.service_type_label}
                      </span>
                    </td>
                    <td>
                      <div className="service-inquiries-customer">
                        <strong>{inquiry.name}</strong>
                        <a href={`mailto:${inquiry.email}`}>{inquiry.email}</a>
                        {inquiry.phone && (
                          <a href={`tel:${inquiry.phone}`}>{inquiry.phone}</a>
                        )}
                      </div>
                    </td>
                    <td className="support-ticket-message-cell">
                      <p>{inquiry.message}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="service-inquiries-pagination">
            <span>Page {page} of {pageCount}</span>
            <button
              type="button"
              className="button button-outline"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              className="button button-outline"
              aria-label="Next page"
              disabled={page >= pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            >
              Next
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
