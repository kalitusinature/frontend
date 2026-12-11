import { useEffect, useState, type FormEvent } from 'react'
import { Download, Printer, Search } from 'lucide-react'
import { api, ApiError } from '../api'
import type { LabelBatch, Product } from '../types'
import { FormField, LoadingState, Modal } from '../components/ui'

export function LabelPrintingPanel({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [products, setProducts] = useState<Product[]>([])
  const [batches, setBatches] = useState<LabelBatch[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [selectedProduct, setSelectedProduct] = useState('')
  const [codeType, setCodeType] = useState<LabelBatch['code_type']>('both')
  const [quantity, setQuantity] = useState('100')
  const [width, setWidth] = useState('50')
  const [height, setHeight] = useState('30')
  const [price, setPrice] = useState('')
  const [batchNumber, setBatchNumber] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [selectedBatch, setSelectedBatch] = useState<LabelBatch | null>(null)
  const [reconcileAction, setReconcileAction] = useState('printed')
  const [reconcileQuantity, setReconcileQuantity] = useState('')
  const [reconcileReason, setReconcileReason] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [productRows, batchRows] = await Promise.all([
        api.products(token),
        api.labelBatches(token),
      ])
      setProducts(productRows)
      setBatches(batchRows.batches)
      if (!selectedProduct && productRows.length) {
        setSelectedProduct(String(productRows[0].id))
        setPrice(String(productRows[0].price_ugx))
      }
    } catch (caught) {
      setError(caught instanceof ApiError || caught instanceof Error ? caught.message : 'Could not load label data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [token])

  const generate = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedProduct) {
      setError('Select a product.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const product = products.find((row) => String(row.id) === selectedProduct)
      const batch = await api.createLabelBatch(token, {
        product: Number(selectedProduct),
        code_type: codeType,
        template: 'standard',
        quantity: Number(quantity),
        label_width_mm: Number(width),
        label_height_mm: Number(height),
        displayed_price_ugx: Number(price || product?.price_ugx || 0),
        batch_number: batchNumber,
        expiry_date: expiryDate || undefined,
      })
      setBatches((current) => [batch, ...current])
      notify(`Label batch ${batch.reference} generated.`)
    } catch (caught) {
      setError(caught instanceof ApiError || caught instanceof Error ? caught.message : 'Could not generate labels.')
    } finally {
      setSaving(false)
    }
  }

  const download = async (batch: LabelBatch) => {
    try {
      const blob = await api.downloadLabelPdf(token, batch.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${batch.reference}-labels.pdf`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (caught) {
      setError(caught instanceof ApiError || caught instanceof Error ? caught.message : 'Could not generate the PDF.')
    }
  }

  const reconcile = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedBatch) return
    setSaving(true)
    setError('')
    try {
      const batch = await api.reconcileLabelBatch(token, selectedBatch.id, {
        action: reconcileAction,
        quantity: Number(reconcileQuantity),
        reason: reconcileReason,
      })
      setBatches((current) => current.map((row) => row.id === batch.id ? batch : row))
      setSelectedBatch(null)
      notify(`Label batch ${batch.reference} reconciled.`)
    } catch (caught) {
      setError(caught instanceof ApiError || caught instanceof Error ? caught.message : 'Could not reconcile labels.')
    } finally {
      setSaving(false)
    }
  }

  const visibleBatches = batches.filter((batch) =>
    `${batch.reference} ${batch.product.name} ${batch.product.sku}`
      .toLocaleLowerCase()
      .includes(search.toLocaleLowerCase()),
  )

  if (loading) return <LoadingState label="Loading barcode and QR workspace…" />

  return (
    <section className="label-printing-panel">
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="label-printing-layout">
        <form className="panel label-generation-form" onSubmit={generate}>
          <div className="panel-heading">
            <div>
              <span className="eyebrow">BARCODE & QR PRINTING</span>
              <h3>Generate label batch</h3>
            </div>
          </div>
          <FormField label="Product">
            <select
              value={selectedProduct}
              onChange={(event) => {
                setSelectedProduct(event.target.value)
                const product = products.find((row) => String(row.id) === event.target.value)
                if (product) setPrice(String(product.price_ugx))
              }}
            >
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}{product.sku ? ` — ${product.sku}` : ''}
                </option>
              ))}
            </select>
          </FormField>
          <div className="label-form-grid">
            <FormField label="Code type">
              <select value={codeType} onChange={(event) => setCodeType(event.target.value as LabelBatch['code_type'])}>
                <option value="barcode">Barcode</option>
                <option value="product_qr">Product QR</option>
                <option value="individual_qr">Individual item QR</option>
                <option value="both">Barcode and QR</option>
              </select>
            </FormField>
            <FormField label="Quantity">
              <input type="number" min="1" max="10000" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            </FormField>
            <FormField label="Width (mm)">
              <input type="number" min="10" value={width} onChange={(event) => setWidth(event.target.value)} />
            </FormField>
            <FormField label="Height (mm)">
              <input type="number" min="10" value={height} onChange={(event) => setHeight(event.target.value)} />
            </FormField>
            <FormField label="Displayed price (UGX)">
              <input type="number" min="0" value={price} onChange={(event) => setPrice(event.target.value)} />
            </FormField>
            <FormField label="Batch or lot number">
              <input value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} />
            </FormField>
            <FormField label="Expiry date">
              <input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
            </FormField>
          </div>
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? 'Generating…' : 'Generate labels'}
          </button>
        </form>

        <div className="panel label-batch-list">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">LABEL BATCHES</span>
              <h3>Generated labels</h3>
            </div>
            <label className="label-search">
              <Search size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search batches" />
            </label>
          </div>
          {visibleBatches.length === 0 ? (
            <div className="empty-state">No label batches found.</div>
          ) : (
            <div className="label-batch-table">
              {visibleBatches.map((batch) => (
                <article className="label-batch-row" key={batch.id}>
                  <div>
                    <strong>{batch.reference}</strong>
                    <span>{batch.product.name}</span>
                  </div>
                  <div>
                    <span>{batch.code_type.replace('_', ' ')}</span>
                    <strong>{batch.quantity_generated} labels</strong>
                  </div>
                  <div>
                    <span>Printed {batch.quantity_printed} · Attached {batch.quantity_attached}</span>
                    <span>Unused {batch.quantity_unused} · Damaged {batch.quantity_damaged}</span>
                  </div>
                  <div className="label-batch-actions">
                    <button type="button" className="button button-small" onClick={() => void download(batch)}>
                      <Download size={15} /> PDF
                    </button>
                    <button type="button" className="button button-small" onClick={() => setSelectedBatch(batch)}>
                      <Printer size={15} /> Reconcile
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {selectedBatch && (
        <Modal title={`Reconcile ${selectedBatch.reference}`} subtitle="Account for every label in this batch." onClose={() => setSelectedBatch(null)}>
          <form className="form-grid" onSubmit={reconcile}>
            <FormField label="Status">
              <select value={reconcileAction} onChange={(event) => setReconcileAction(event.target.value)}>
                <option value="printed">Printed</option>
                <option value="attached">Activated / attached</option>
                <option value="unused">Unused</option>
                <option value="damaged">Damaged</option>
                <option value="lost">Lost</option>
                <option value="returned">Returned</option>
                <option value="voided">Voided</option>
              </select>
            </FormField>
            <FormField label="Quantity">
              <input type="number" min="0" max={selectedBatch.quantity_generated} value={reconcileQuantity} onChange={(event) => setReconcileQuantity(event.target.value)} />
            </FormField>
            <FormField label="Reason">
              <input value={reconcileReason} onChange={(event) => setReconcileReason(event.target.value)} />
            </FormField>
            <button className="button button-primary" type="submit" disabled={saving}>Save reconciliation</button>
          </form>
        </Modal>
      )}
    </section>
  )
}
