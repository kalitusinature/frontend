import { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  RotateCcw,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import type {
  CustomerReviewStatus,
  StaffReviewRow,
  StaffReviewWorkspace,
} from '../types'
import { ErrorState, LoadingState } from '../components/ui'
import './ReviewsPage.css'

const emptyStats: StaffReviewWorkspace['stats'] = {
  total: 0,
  pending: 0,
  published: 0,
  hidden: 0,
  average_rating: null,
}

const statusLabel: Record<CustomerReviewStatus, string> = {
  pending: 'Pending',
  published: 'Published',
  hidden: 'Hidden',
}

function formatReviewDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
}

function ReviewCard({
  review,
  busy,
  onModerate,
  onDelete,
}: {
  review: StaffReviewRow
  busy: boolean
  onModerate: (review: StaffReviewRow, status: CustomerReviewStatus) => void
  onDelete: (review: StaffReviewRow) => void
}) {
  const targetName = review.product_name || review.lodge_name || 'Product unavailable'
  return (
    <article className="review-management-card">
      <div className="review-management-card-header">
        <div className="review-management-customer">
          <strong>{review.reviewer_name}</strong>
          {review.email && <span>{review.email}</span>}
        </div>
        <span className={`review-status review-status-${review.status}`}>
          {statusLabel[review.status]}
        </span>
      </div>
      <div className="review-management-meta">
        <span className="review-product-name">{targetName}</span>
        <span className="review-stars" aria-label={`${review.rating} out of 5 stars`}>
          {Array.from({ length: 5 }, (_, index) => (
            <Star
              key={index}
              size={15}
              fill={index < review.rating ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          ))}
          <b>{review.rating}/5</b>
        </span>
        <time dateTime={review.created_at}>{formatReviewDate(review.created_at)}</time>
      </div>
      <p className="review-management-comment">{review.comment}</p>
      <div className="review-management-actions">
        {review.status !== 'published' && (
          <button
            type="button"
            className="review-action-publish"
            disabled={busy}
            onClick={() => onModerate(review, 'published')}
          >
            {review.status === 'hidden' ? <RotateCcw size={15} /> : <Check size={15} />}
            {review.status === 'hidden' ? 'Restore & publish' : 'Approve & publish'}
          </button>
        )}
        {review.status === 'published' && (
          <button
            type="button"
            className="review-action-secondary"
            disabled={busy}
            onClick={() => onModerate(review, 'hidden')}
          >
            <EyeOff size={15} /> Hide
          </button>
        )}
        {review.status === 'pending' && (
          <button
            type="button"
            className="review-action-secondary"
            disabled={busy}
            onClick={() => onModerate(review, 'hidden')}
          >
            <Eye size={15} /> Reject
          </button>
        )}
        <button
          type="button"
          className="review-action-delete"
          disabled={busy}
          onClick={() => onDelete(review)}
        >
          <Trash2 size={15} /> Delete
        </button>
      </div>
    </article>
  )
}

export function ReviewsPage({ token }: { token: string }) {
  const [workspace, setWorkspace] = useState<StaffReviewWorkspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [queryInput, setQueryInput] = useState('')
  const [status, setStatus] = useState('')
  const [product, setProduct] = useState('')
  const [rating, setRating] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [page, setPage] = useState(1)
  const [busyReviewId, setBusyReviewId] = useState<number | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError('')
      api.staffReviews(token, {
        page,
        search: queryInput.trim(),
        status,
        product,
        rating,
        start,
        end,
      })
        .then((response) => {
          if (active) setWorkspace(response)
        })
        .catch((requestError: unknown) => {
          if (active) {
            setError(
              requestError instanceof Error
                ? requestError.message
                : 'Could not load customer reviews.',
            )
          }
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, 120)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [end, page, product, queryInput, rating, refreshKey, start, status, token])

  const updateFilter = (update: () => void) => {
    update()
    setPage(1)
  }

  const moderate = async (review: StaffReviewRow, nextStatus: CustomerReviewStatus) => {
    setBusyReviewId(review.id)
    setError('')
    setNotice('')
    try {
      await api.moderateReview(token, review.id, nextStatus)
      setNotice(
        nextStatus === 'published'
          ? 'Review published on the public website.'
          : 'Review hidden from the public website.',
      )
      setRefreshKey((current) => current + 1)
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update this review.')
    } finally {
      setBusyReviewId(null)
    }
  }

  const removeReview = async (review: StaffReviewRow) => {
    if (!window.confirm(`Permanently delete the review from ${review.reviewer_name}?`)) return
    setBusyReviewId(review.id)
    setError('')
    setNotice('')
    try {
      await api.deleteReview(token, review.id)
      setNotice('Review permanently deleted.')
      setRefreshKey((current) => current + 1)
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete this review.')
    } finally {
      setBusyReviewId(null)
    }
  }

  const copyReviewLink = async () => {
    if (!workspace?.review_url) return
    setError('')
    setNotice('')
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access is unavailable in this browser.')
      }
      await navigator.clipboard.writeText(workspace.review_url)
      setNotice('Public review link copied.')
    } catch (copyError: unknown) {
      setError(copyError instanceof Error ? copyError.message : 'Could not copy the review link.')
    }
  }

  const stats = workspace?.stats ?? emptyStats
  const totalPages = Math.max(1, Math.ceil((workspace?.count ?? 0) / 25))

  return (
    <section className="reviews-page">
      <header className="reviews-page-heading">
        <div>
          <span className="reviews-eyebrow">CUSTOMER FEEDBACK</span>
          <h1>Reviews &amp; Ratings</h1>
          <p>Review submissions, manage publication, and share your public review link.</p>
        </div>
      </header>

      <section className="reviews-link-panel" aria-label="Public review submission link">
        <div>
          <span className="reviews-eyebrow">SHARE WITH CUSTOMERS</span>
          <h2>Public review link</h2>
          <p>Customers can choose a product and submit feedback. New reviews stay private until published.</p>
        </div>
        <div className="reviews-link-control">
          <input
            aria-label="Public review submission link"
            value={workspace?.review_url ?? ''}
            readOnly
            placeholder="Loading public link…"
          />
          <button type="button" onClick={() => void copyReviewLink()} disabled={!workspace?.review_url}>
            <Copy size={16} /> Copy link
          </button>
        </div>
      </section>

      {error && <ErrorState message={error} />}
      {notice && <p className="reviews-notice" role="status">{notice}</p>}

      <section className="reviews-metrics" aria-label="Review statistics">
        <article><span>Total reviews</span><strong>{stats.total}</strong><small>All submissions</small></article>
        <article><span>Average rating</span><strong>{stats.average_rating == null ? '—' : `${Number(stats.average_rating).toFixed(1)} / 5`}</strong><small>Published reviews</small></article>
        <article><span>Pending</span><strong>{stats.pending}</strong><small>Awaiting moderation</small></article>
        <article><span>Published</span><strong>{stats.published}</strong><small>Visible on the website</small></article>
        <article><span>Hidden</span><strong>{stats.hidden}</strong><small>Not shown publicly</small></article>
      </section>

      <section className="reviews-filter-panel" aria-label="Filter customer reviews">
        <label className="reviews-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={queryInput}
            onChange={(event) => updateFilter(() => setQueryInput(event.target.value))}
            placeholder="Search customer or product"
            aria-label="Search by customer or product"
          />
        </label>
        <label>
          <span>Status</span>
          <select value={status} onChange={(event) => updateFilter(() => setStatus(event.target.value))}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="published">Published</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <label>
          <span>Product</span>
          <select value={product} onChange={(event) => updateFilter(() => setProduct(event.target.value))}>
            <option value="">All products</option>
            {(workspace?.products ?? []).map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Rating</span>
          <select value={rating} onChange={(event) => updateFilter(() => setRating(event.target.value))}>
            <option value="">All ratings</option>
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>{value} stars</option>
            ))}
          </select>
        </label>
        <label>
          <span>From</span>
          <input type="date" value={start} onChange={(event) => updateFilter(() => setStart(event.target.value))} />
        </label>
        <label>
          <span>To</span>
          <input type="date" value={end} onChange={(event) => updateFilter(() => setEnd(event.target.value))} />
        </label>
      </section>

      {loading && !workspace ? (
        <LoadingState label="Loading reviews…" />
      ) : loading ? (
        <p className="reviews-loading-note" role="status">Updating reviews…</p>
      ) : null}

      {!loading && !error && workspace && (
        <>
          {workspace.results.length ? (
            <div className="reviews-list">
              {workspace.results.map((review) => (
                <ReviewCard
                  key={review.id}
                  review={review}
                  busy={busyReviewId === review.id}
                  onModerate={(row, nextStatus) => void moderate(row, nextStatus)}
                  onDelete={(row) => void removeReview(row)}
                />
              ))}
            </div>
          ) : (
            <div className="reviews-empty">
              <Star size={24} />
              <strong>No reviews match these filters</strong>
              <span>New public submissions will appear here for moderation.</span>
            </div>
          )}
          <footer className="reviews-pagination">
            <span>{workspace.count} review{workspace.count === 1 ? '' : 's'} · Page {page} of {totalPages}</span>
            <div>
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
            </div>
          </footer>
        </>
      )}
    </section>
  )
}
