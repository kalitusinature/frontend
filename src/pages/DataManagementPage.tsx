import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Database, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { ApiError, api } from '../api'
import type { TransactionalDataPurgeResult, TransactionalDataSummary } from '../types'
import { ErrorState, LoadingState, Modal, PageHeading } from '../components/ui'
import './DataManagementPage.css'

const confirmationPhrase = 'DELETE ALL TRANSACTION DATA'

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError || error instanceof Error ? error.message : fallback
}

export function DataManagementPage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [summary, setSummary] = useState<TransactionalDataSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [confirmationText, setConfirmationText] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [lastResult, setLastResult] = useState<TransactionalDataPurgeResult | null>(null)

  const loadSummary = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setSummary(await api.transactionalDataSummary(token))
    } catch (error: unknown) {
      setLoadError(getErrorMessage(error, 'Could not load transactional data counts.'))
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadSummary()
  }, [loadSummary])

  const clearAll = async () => {
    setDeleting(true)
    setDeleteError('')
    try {
      const result = await api.purgeTransactionalData(token, confirmationText)
      setLastResult(result)
      setSummary((current) => current ? {
        ...current,
        orders: 0,
        reservations: 0,
        payments: 0,
        payment_receipts: 0,
        order_items: 0,
        customer_reviews: 0,
        stock_deduction_records: 0,
        linked_sales_documents: 0,
        inventory_movements_preserved: result.preserved.inventory_movements,
        journal_entries_preserved: result.preserved.journal_entries,
        cash_transactions_preserved: result.preserved.cash_transactions,
      } : current)
      setConfirmationOpen(false)
      setConfirmationText('')
      notify('All orders, reservations, payments, and receipts were deleted. Accounting and inventory ledgers were preserved.')
      void loadSummary()
    } catch (error: unknown) {
      setDeleteError(getErrorMessage(error, 'Could not delete transactional data. No records were changed.'))
    } finally {
      setDeleting(false)
    }
  }

  const startConfirmation = () => {
    setDeleteError('')
    setConfirmationText('')
    setConfirmationOpen(true)
  }

  const rows: Array<{ label: string; key: keyof TransactionalDataSummary }> = [
    { label: 'Orders', key: 'orders' },
    { label: 'Reservations', key: 'reservations' },
    { label: 'Payments', key: 'payments' },
    { label: 'Payment receipts', key: 'payment_receipts' },
    { label: 'Order items removed with orders', key: 'order_items' },
    { label: 'Customer reviews tied to orders or reservations', key: 'customer_reviews' },
    { label: 'Order stock-deduction markers', key: 'stock_deduction_records' },
  ]

  return (
    <div className="data-management-page">
      <PageHeading
        eyebrow="SYSTEM ADMINISTRATION"
        title="Data"
        description="Review and permanently clear transactional records. This workspace is available to superadmins only."
        action={
          <button
            type="button"
            className="button button-outline"
            disabled={loading}
            onClick={() => void loadSummary()}
          >
            <RefreshCw size={15} /> Refresh counts
          </button>
        }
      />

      <section className="data-management-warning" role="note">
        <span className="data-management-warning-icon"><AlertTriangle size={20} /></span>
        <div>
          <strong>Permanent transaction cleanup</strong>
          <p>
            This action deletes every order and reservation, including related payments and receipts.
            It also deletes order items, related customer reviews, and stock-deduction markers.
            It cannot be undone.
          </p>
        </div>
      </section>

      {loadError && <ErrorState message={loadError} retry={() => void loadSummary()} />}
      {loading && !summary ? (
        <LoadingState label="Loading transactional data counts…" />
      ) : summary && (
        <>
          <section className="data-management-panel">
            <div className="data-management-panel-heading">
              <div>
                <span className="data-management-eyebrow">LIVE DATABASE COUNTS</span>
                <h2>Records included in the purge</h2>
                <p>Counts include all dates and statuses. No filters are applied.</p>
              </div>
              <Database size={21} />
            </div>
            <div className="data-management-table-wrap">
              <table className="data-management-table">
                <thead><tr><th>Record type</th><th>Records</th></tr></thead>
                <tbody>
                  {rows.map(({ label, key }) => (
                    <tr key={key}>
                      <td>{label}</td>
                      <td>{summary[key].toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="data-management-preserve">
            <ShieldCheck size={19} />
            <div>
              <strong>Financial and stock ledgers are retained</strong>
              <p>
                Posted inventory movements, journal entries, and cash transactions are not deleted.
                Sales documents are retained; links to deleted reservations and orders are removed.
              </p>
              <div className="data-management-preserve-counts">
                <span>{summary.inventory_movements_preserved.toLocaleString()} inventory movements</span>
                <span>{summary.journal_entries_preserved.toLocaleString()} journal entries</span>
                <span>{summary.cash_transactions_preserved.toLocaleString()} cash transactions</span>
                <span>{summary.linked_sales_documents.toLocaleString()} linked sales documents retained</span>
              </div>
            </div>
          </section>

          {lastResult && (
            <section className="data-management-completion" role="status">
              <strong>Cleanup completed</strong>
              <p>
                Deleted {lastResult.deleted.orders.toLocaleString()} orders,{' '}
                {lastResult.deleted.reservations.toLocaleString()} reservations,{' '}
                {lastResult.deleted.payments.toLocaleString()} payments and{' '}
                {lastResult.deleted.payment_receipts.toLocaleString()} receipts.
                Financial and inventory ledgers were preserved.
              </p>
            </section>
          )}

          <div className="data-management-actions">
            <span>Only superadmins can perform this permanent action.</span>
            <button type="button" className="button button-danger" onClick={startConfirmation}>
              <Trash2 size={16} /> Delete all transactional data
            </button>
          </div>
        </>
      )}

      {confirmationOpen && summary && (
        <Modal
          title="Permanently delete all transactional data?"
          subtitle="All orders, reservations, payments, and receipts will be deleted from the database."
          onClose={() => {
            if (!deleting) {
              setConfirmationOpen(false)
              setConfirmationText('')
              setDeleteError('')
            }
          }}
        >
          <div className="data-management-confirmation">
            <div className="data-management-confirmation-summary">
              <strong>This will permanently delete:</strong>
              <ul>
                <li>{summary.orders.toLocaleString()} orders and their order items</li>
                <li>{summary.reservations.toLocaleString()} reservations</li>
                <li>{summary.payments.toLocaleString()} payments and {summary.payment_receipts.toLocaleString()} receipts</li>
                <li>{summary.customer_reviews.toLocaleString()} reviews and {summary.stock_deduction_records.toLocaleString()} stock-deduction markers tied to these transactions</li>
              </ul>
              <p>Posted stock movements, journal entries, cash transactions, and sales documents will be preserved.</p>
            </div>
            <label className="data-management-confirm-label">
              Type <code>{confirmationPhrase}</code> to confirm
              <input
                autoComplete="off"
                value={confirmationText}
                onChange={(event) => setConfirmationText(event.target.value)}
                disabled={deleting}
              />
            </label>
            {deleteError && <div className="form-error" role="alert">{deleteError}</div>}
            <div className="data-management-confirm-actions">
              <button
                type="button"
                className="button button-outline"
                disabled={deleting}
                onClick={() => {
                  setConfirmationOpen(false)
                  setConfirmationText('')
                  setDeleteError('')
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-danger"
                disabled={deleting || confirmationText !== confirmationPhrase}
                onClick={() => void clearAll()}
              >
                <Trash2 size={15} /> {deleting ? 'Deleting records…' : 'Permanently delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
