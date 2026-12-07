import { useEffect, useState } from 'react'
import { ApiError, api } from '../api'
import type {
  Paginated,
  ServiceInquiry,
  ServiceInquiryType,
} from '../types'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeading,
} from '../components/ui'
import { formatDateTime } from '../utils'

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
  const requestKey = `${token}:${page}:${serviceType}`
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
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            Refresh
          </button>
        }
      />
      <label>
        Filter by service{' '}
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
      </label>
      {error && (
        <ErrorState
          message={error}
          retry={() => setRefreshKey((value) => value + 1)}
        />
      )}
      {loading ? (
        <LoadingState label="Loading service inquiries…" />
      ) : inquiries.length === 0 ? (
        <EmptyState
          title="No service inquiries yet"
          description="Inquiries submitted from the service pages will appear here."
        />
      ) : (
        <>
          <div className="table-wrap">
            <table className="data-table">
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
                    <td>{inquiry.service_type_label}</td>
                    <td>
                      <div className="support-ticket-customer">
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
          <div className="pagination-controls support-ticket-pagination">
            <span>
              {data?.count ?? 0} {data?.count === 1 ? 'inquiry' : 'inquiries'}
            </span>
            <button
              type="button"
              className="button button-outline"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className="button button-outline"
              disabled={page >= pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  )
}
