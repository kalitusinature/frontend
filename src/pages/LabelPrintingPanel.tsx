import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Download, Printer, Search, ScanLine } from 'lucide-react'
import { api, ApiError } from '../api'
import type { IScannerControls } from '@zxing/browser'
import type { LabelBatch, LabelResolveResponse, Product } from '../types'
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
  const [activationOpen, setActivationOpen] = useState(false)
  const [activationCode, setActivationCode] = useState('')
  const [activationReason, setActivationReason] = useState('')
  const [activationError, setActivationError] = useState('')
  const [activationNotice, setActivationNotice] = useState('')
  const [activationLoading, setActivationLoading] = useState(false)
  const [resolvedLabel, setResolvedLabel] = useState<LabelResolveResponse | null>(null)
  const [confirmAttachment, setConfirmAttachment] = useState(false)
  const [activationCameraOpen, setActivationCameraOpen] = useState(false)
  const activationVideoRef = useRef<HTMLVideoElement>(null)
  const activationCameraControlsRef = useRef<IScannerControls | null>(null)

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

  const resolveActivationCode = async (event: FormEvent) => {
    event.preventDefault()
    const code = activationCode.trim()
    if (!code) return
    setActivationLoading(true)
    setActivationError('')
    setActivationNotice('')
    setResolvedLabel(null)
    setConfirmAttachment(false)
    try {
      const result = await api.resolveLabelCode(token, code)
      if (result.type !== 'individual') {
        setActivationError('This is a product code, not an individual item label. Scan the QR or barcode on a specific item.')
        return
      }
      setResolvedLabel(result)
    } catch (caught) {
      setActivationError(caught instanceof ApiError || caught instanceof Error ? caught.message : 'Could not resolve this label.')
    } finally {
      setActivationLoading(false)
    }
  }

  const activateResolvedLabel = async (event: FormEvent) => {
    event.preventDefault()
    if (!resolvedLabel || !confirmAttachment) return
    const item = resolvedLabel
    setActivationLoading(true)
    setActivationError('')
    try {
      await api.labelItemAction(token, {
        identifier: item.identifier,
        action: 'activate',
        reason: activationReason.trim(),
      })
      setActivationNotice(`${item.identifier} is active and ready for POS scanning.`)
      setBatches((current) => current.map((batch) => (
        batch.reference === item.batch
          ? {
              ...batch,
              quantity_attached: batch.quantity_attached + 1,
              quantity_unused: item.status === 'unused'
                ? Math.max(0, batch.quantity_unused - 1)
                : batch.quantity_unused,
              identifiers: batch.identifiers.map((labelIdentifier) => (
                labelIdentifier.identifier === item.identifier
                  ? { ...labelIdentifier, status: 'activated' }
                  : labelIdentifier
              )),
            }
          : batch
      )))
      setResolvedLabel(null)
      setActivationCode('')
      setActivationReason('')
      setConfirmAttachment(false)
    } catch (caught) {
      setActivationError(caught instanceof ApiError || caught instanceof Error ? caught.message : 'Could not activate this label.')
    } finally {
      setActivationLoading(false)
    }
  }

  useEffect(() => {
    if (!activationCameraOpen) return
    const video = activationVideoRef.current
    if (!video) {
      setActivationError('Could not initialize the camera preview.')
      setActivationCameraOpen(false)
      return
    }

    let stopped = false
    let controls: IScannerControls | null = null
    const startReader = async () => {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        if (stopped) return
        const reader = new BrowserMultiFormatReader()
        controls = await reader.decodeFromVideoDevice(
          undefined,
          video,
          (result, scanError, scannerControls) => {
            controls = scannerControls
            activationCameraControlsRef.current = scannerControls
            if (stopped) {
              scannerControls.stop()
              return
            }
            if (result) {
              stopped = true
              scannerControls.stop()
              activationCameraControlsRef.current = null
              setActivationCameraOpen(false)
              setActivationCode(result.getText())
            } else if (
              scanError
              && !['NotFoundException', 'ChecksumException', 'FormatException']
                .includes(scanError.getKind())
            ) {
              stopped = true
              scannerControls.stop()
              activationCameraControlsRef.current = null
              setActivationError(scanError.message || 'Camera scanning failed.')
              setActivationCameraOpen(false)
            }
          },
        )
        activationCameraControlsRef.current = controls
        if (stopped) controls.stop()
      } catch (caught) {
        if (stopped) return
        stopped = true
        activationCameraControlsRef.current?.stop()
        activationCameraControlsRef.current = null
        setActivationError(caught instanceof Error ? caught.message : 'Could not start the camera.')
        setActivationCameraOpen(false)
      }
    }
    void startReader()

    return () => {
      stopped = true
      controls?.stop()
      activationCameraControlsRef.current?.stop()
      activationCameraControlsRef.current = null
    }
  }, [activationCameraOpen])

  const closeActivation = () => {
    setActivationCameraOpen(false)
    activationCameraControlsRef.current?.stop()
    activationCameraControlsRef.current = null
    setActivationOpen(false)
    setActivationCode('')
    setResolvedLabel(null)
    setActivationError('')
    setActivationNotice('')
    setConfirmAttachment(false)
  }

  const visibleBatches = batches.filter((batch) =>
    `${batch.reference} ${batch.product.name} ${batch.product.sku}`
      .toLocaleLowerCase()
      .includes(search.toLocaleLowerCase()),
  )
  const activationEligible = resolvedLabel
    ? ['generated', 'printed', 'issued', 'unused'].includes(resolvedLabel.status)
    : false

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
            <div className="label-batch-tools">
              <button
                type="button"
                className="button button-small"
                onClick={() => {
                  setActivationOpen(true)
                  setActivationError('')
                  setActivationNotice('')
                }}
              >
                <ScanLine size={15} /> Activate item
              </button>
              <label className="label-search">
                <Search size={16} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search batches" />
              </label>
            </div>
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
                    {(batch.code_type === 'individual_qr' || batch.code_type === 'both') && (
                      <button
                        type="button"
                        className="button button-small"
                        onClick={() => {
                          setActivationOpen(true)
                          setActivationError('')
                          setActivationNotice('')
                        }}
                      >
                        <ScanLine size={15} /> Activate
                      </button>
                    )}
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

      {activationOpen && (
        <Modal
          title="Activate individual label"
          subtitle="Scan a specific item label and confirm it is attached before enabling POS sales."
          onClose={closeActivation}
        >
          {activationNotice && <div className="form-success" role="status">{activationNotice}</div>}
          {activationError && <div className="form-error" role="alert">{activationError}</div>}
          <form className="label-activation-scan" onSubmit={resolveActivationCode}>
            <FormField label="Scan or enter the item's QR / barcode">
              <input
                autoFocus
                value={activationCode}
                onChange={(event) => setActivationCode(event.target.value)}
                placeholder="Scan with a reader or enter the code"
              />
            </FormField>
            <div className="label-activation-controls">
              <button className="button button-primary" type="submit" disabled={activationLoading || !activationCode.trim()}>
                {activationLoading ? 'Checking…' : 'Find item'}
              </button>
              <button
                className="button"
                type="button"
                disabled={activationLoading || activationCameraOpen}
                onClick={() => {
                  setActivationError('')
                  setActivationCameraOpen(true)
                }}
              >
                <ScanLine size={15} /> Use camera
              </button>
            </div>
          </form>
          {activationCameraOpen && (
            <video
              ref={activationVideoRef}
              className="label-activation-video"
              autoPlay
              muted
              playsInline
            />
          )}
          {resolvedLabel && (
            <div className="label-activation-details">
              <div>
                <span>Product</span>
                <strong>{resolvedLabel.product.name}</strong>
              </div>
              <div>
                <span>Item code</span>
                <strong>{resolvedLabel.identifier}</strong>
              </div>
              <div>
                <span>Current status</span>
                <strong>{resolvedLabel.status}</strong>
              </div>
              {resolvedLabel.batch_number && (
                <div>
                  <span>Lot</span>
                  <strong>{resolvedLabel.batch_number}</strong>
                </div>
              )}
              {activationEligible ? (
                <form className="label-activation-confirm" onSubmit={activateResolvedLabel}>
                  <FormField label="Reason (optional)">
                    <input value={activationReason} onChange={(event) => setActivationReason(event.target.value)} />
                  </FormField>
                  <label>
                    <input
                      type="checkbox"
                      checked={confirmAttachment}
                      onChange={(event) => setConfirmAttachment(event.target.checked)}
                    />
                    I confirm this label is attached to the physical item.
                  </label>
                  <button
                    className="button button-primary"
                    type="submit"
                    disabled={activationLoading || !confirmAttachment}
                  >
                    {activationLoading ? 'Activating…' : 'Confirm activation'}
                  </button>
                </form>
              ) : (
                <div className="form-error" role="alert">
                  This item cannot be activated from its current status ({resolvedLabel.status}).
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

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
