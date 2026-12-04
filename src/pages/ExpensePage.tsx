import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FileImage,
  Plus,
  Receipt,
  RefreshCcw,
  Send,
  Wallet,
  X,
  XCircle,
} from 'lucide-react'
import { api } from '../api'
import type { StaffExpenseRequest, StaffExpenseWorkspace } from '../purchasingTypes'
import { EmptyState, ErrorState, FormField, LoadingState, Modal } from '../components/ui'
import { formatDate, formatDateTime, formatUGX } from '../utils'
import './ExpensePage.css'

type ExpenseFilter = 'all' | StaffExpenseRequest['status']

const filters: Array<{ value: ExpenseFilter; label: string }> = [
  { value: 'all', label: 'All requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

function todayAsLocalDate() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10)
}

export function ExpensePage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [workspace, setWorkspace] = useState<StaffExpenseWorkspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [filter, setFilter] = useState<ExpenseFilter>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [processingId, setProcessingId] = useState<number | null>(null)
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({})
  const [categoryId, setCategoryId] = useState('')
  const [expenseDate, setExpenseDate] = useState(todayAsLocalDate)
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [receipt, setReceipt] = useState<File | null>(null)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    void api.staffExpenses(token)
      .then((data) => {
        if (active) setWorkspace(data)
      })
      .catch((requestError: unknown) => {
        if (active) {
          setWorkspace(null)
          setError(requestError instanceof Error ? requestError.message : 'Could not load expenses.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, refreshKey])

  const requests = workspace?.requests ?? []
  const filteredRequests = useMemo(
    () => requests.filter((request) => filter === 'all' || request.status === filter),
    [filter, requests],
  )
  const counts = useMemo(() => ({
    pending: requests.filter((request) => request.status === 'pending').length,
    approved: requests.filter((request) => request.status === 'approved').length,
    rejected: requests.filter((request) => request.status === 'rejected').length,
  }), [requests])

  const submitExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')
    setSubmitting(true)
    try {
      await api.submitStaffExpense(token, {
        category_id: Number(categoryId),
        expense_date: expenseDate,
        description: description.trim(),
        amount_ugx: amount,
        ...(receipt ? { receipt } : {}),
      })
      setFormOpen(false)
      setCategoryId('')
      setExpenseDate(todayAsLocalDate())
      setDescription('')
      setAmount('')
      setReceipt(null)
      setRefreshKey((value) => value + 1)
      notify('Expense submitted for approval.')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not submit expense.')
    } finally {
      setSubmitting(false)
    }
  }

  const reviewExpense = async (
    request: StaffExpenseRequest,
    decision: 'approved' | 'rejected',
  ) => {
    setError('')
    setProcessingId(request.id)
    try {
      await api.decideStaffExpense(token, request.id, {
        decision,
        notes: reviewNotes[request.id]?.trim() ?? '',
      })
      setReviewNotes((current) => {
        const next = { ...current }
        delete next[request.id]
        return next
      })
      setRefreshKey((value) => value + 1)
      notify(decision === 'approved'
        ? 'Expense approved and posted as a payable. Record payment separately when reimbursed.'
        : 'Expense rejected.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not review this expense.')
    } finally {
      setProcessingId(null)
    }
  }

  return (
    <div className="expenses-page">
      <header className="expenses-heading">
        <div className="expenses-heading-icon"><Receipt size={22} strokeWidth={1.8} /></div>
        <div className="expenses-heading-copy">
          <span className="expenses-eyebrow">STAFF WORKSPACE / EXPENSES</span>
          <h2>Expense requests</h2>
          <p>Submit work expenses for review. Approval records an expense payable; reimbursement is tracked separately.</p>
        </div>
        <button type="button" className="button button-primary expenses-submit-button" onClick={() => {
          setFormError('')
          setFormOpen(true)
        }}>
          <Plus size={16} /> Submit expense
        </button>
      </header>

      {workspace?.can_review && (
        <section className="expenses-summary" aria-label="Expense request summary">
          <article className="expenses-summary-card is-pending">
            <span className="expenses-summary-icon"><Clock3 size={17} /></span>
            <div><span>Awaiting review</span><strong>{counts.pending}</strong></div>
          </article>
          <article className="expenses-summary-card is-approved">
            <span className="expenses-summary-icon"><CheckCircle2 size={17} /></span>
            <div><span>Approved</span><strong>{counts.approved}</strong></div>
          </article>
          <article className="expenses-summary-card is-rejected">
            <span className="expenses-summary-icon"><XCircle size={17} /></span>
            <div><span>Rejected</span><strong>{counts.rejected}</strong></div>
          </article>
        </section>
      )}

      <section className="expenses-list-panel">
        <div className="expenses-list-heading">
          <div>
            <span className="expenses-eyebrow">{workspace?.can_review ? 'APPROVAL QUEUE' : 'MY SUBMISSIONS'}</span>
            <h3>{workspace?.can_review ? 'Expense requests' : 'My expense requests'}</h3>
            <p>{workspace?.can_review
              ? 'Review staff submissions. You cannot review an expense you submitted.'
              : 'Track the approval status of expenses you have submitted.'}</p>
          </div>
          <button type="button" className="button button-outline button-small expenses-refresh" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading}>
            <RefreshCcw size={14} /> Refresh
          </button>
        </div>

        {workspace?.can_review && (
          <div className="expenses-filter-tabs" role="tablist" aria-label="Filter expense requests">
            {filters.map((item) => (
              <button
                type="button"
                role="tab"
                aria-selected={filter === item.value}
                key={item.value}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
                {item.value !== 'all' && <span>{counts[item.value]}</span>}
              </button>
            ))}
          </div>
        )}

        {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
        {loading ? <LoadingState label="Loading expense requests…" /> : (
          <div className="expenses-request-list">
            {filteredRequests.length ? filteredRequests.map((request) => {
              const isOwnRequest = request.is_mine
              const canReviewRequest = Boolean(
                workspace?.can_review &&
                request.status === 'pending' &&
                !isOwnRequest,
              )
              return (
                <article className={`expense-request-card is-${request.status}`} key={request.id}>
                  <div className="expense-request-main">
                    <div className="expense-request-topline">
                      <span className="expense-request-reference">{request.reference}</span>
                      <span className={`expense-status-badge is-${request.status}`}>
                        {request.status === 'pending' && <Clock3 size={12} />}
                        {request.status === 'approved' && <CheckCircle2 size={12} />}
                        {request.status === 'rejected' && <XCircle size={12} />}
                        {request.status}
                      </span>
                    </div>
                    <div className="expense-request-title-row">
                      <h4>{request.description}</h4>
                      <strong>{formatUGX(Number(request.amount_ugx))}</strong>
                    </div>
                    <div className="expense-request-meta">
                      <span><Wallet size={13} />{request.category}</span>
                      <span><CalendarDays size={13} />{formatDate(request.expense_date)}</span>
                      {workspace?.can_review && <span>Submitted by {request.submitted_by}</span>}
                    </div>
                    {request.receipt_url && (
                      <a className="expense-receipt-link" href={request.receipt_url} target="_blank" rel="noreferrer">
                        <FileImage size={14} /> View receipt
                      </a>
                    )}
                    {request.review_notes && (
                      <div className="expense-review-note">
                        <strong>Reviewer note</strong>
                        <span>{request.review_notes}</span>
                      </div>
                    )}
                    {request.reviewed_by && (
                      <div className="expense-review-meta">
                        {request.status === 'approved' ? 'Approved' : 'Reviewed'} by {request.reviewed_by}
                        {request.reviewed_at ? ` · ${formatDateTime(request.reviewed_at)}` : ''}
                      </div>
                    )}
                    {request.journal_reference && (
                      <div className="expense-journal-reference">
                        Posted to accounting · {request.finance_reference} · Journal {request.journal_reference}
                      </div>
                    )}
                  </div>
                  {canReviewRequest && (
                    <div className="expense-review-actions">
                      <label>
                        <span>Review note <small>Optional</small></span>
                        <textarea
                          rows={2}
                          value={reviewNotes[request.id] ?? ''}
                          onChange={(event) => setReviewNotes((current) => ({ ...current, [request.id]: event.target.value }))}
                          placeholder="Add a note for the employee"
                          maxLength={2000}
                        />
                      </label>
                      <div>
                        <button
                          type="button"
                          className="button button-outline expense-reject-button"
                          onClick={() => void reviewExpense(request, 'rejected')}
                          disabled={processingId === request.id}
                        >
                          <X size={14} /> Reject
                        </button>
                        <button
                          type="button"
                          className="button button-primary"
                          onClick={() => void reviewExpense(request, 'approved')}
                          disabled={processingId === request.id}
                        >
                          <Check size={14} /> Approve &amp; post payable
                        </button>
                      </div>
                    </div>
                  )}
                  {workspace?.can_review && request.status === 'pending' && isOwnRequest && (
                    <div className="expense-own-request-note">You cannot approve your own expense request.</div>
                  )}
                </article>
              )
            }) : (
              <div className="expenses-empty-state">
                <EmptyState
                  title={filter === 'all' ? 'No expense requests yet' : `No ${filter} requests`}
                  description={workspace?.can_review
                    ? 'New staff expense submissions will appear here.'
                    : 'Submit an expense to start tracking its approval.'}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {formOpen && (
        <Modal
          title="Submit an expense"
          subtitle="Your request will be sent to an Admin or Manager for approval."
          onClose={() => {
            if (!submitting) setFormOpen(false)
          }}
        >
          <form className="editor-form expense-request-form" onSubmit={(event) => void submitExpense(event)}>
            <div className="form-grid">
              <FormField label="Expense category">
                <select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                  <option value="">Select category</option>
                  {(workspace?.categories ?? []).map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Expense date">
                <input required type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} />
              </FormField>
              <FormField label="Amount (UGX)">
                <input required type="number" min="0.01" max="999999999999.99" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
              </FormField>
              <FormField className="expense-description-field" label="Description">
                <textarea required maxLength={240} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What was purchased and why?" />
              </FormField>
              <FormField className="expense-receipt-field" label="Receipt or photo (optional)">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => setReceipt(event.target.files?.[0] ?? null)}
                />
                <small>PNG, JPG or WebP, up to 10 MB.</small>
              </FormField>
            </div>
            {workspace?.categories.length === 0 && (
              <div className="expense-category-notice" role="status">
                Expense categories are not configured yet. Ask an Accounting user to add a category before submitting.
              </div>
            )}
            {receipt && <div className="expense-selected-receipt"><FileImage size={14} />{receipt.name}</div>}
            {formError && <ErrorState message={formError} />}
            <div className="finance-modal-actions">
              <button type="button" className="button button-outline" onClick={() => setFormOpen(false)} disabled={submitting}>Cancel</button>
              <button type="submit" className="button button-primary" disabled={submitting || !workspace?.categories.length}>
                <Send size={14} /> {submitting ? 'Submitting…' : 'Send for approval'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
