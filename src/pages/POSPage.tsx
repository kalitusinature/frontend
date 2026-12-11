import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { IScannerControls } from '@zxing/browser'
import { Minus, Plus, Printer, Search, ShoppingBag, ShoppingCart, Trash2, X } from 'lucide-react'
import { ApiError, api } from '../api'
import { ReservationsPage } from './ReservationsPage'
import type {
  POSCheckoutResponse,
  POSProduct,
  POSResolveResponse,
} from '../types'
import { formatUGX } from '../utils'
import { FormField, Modal, PageHeading } from '../components/ui'
import './POSPage.css'

type CartLine = {
  product: POSProduct
  quantity: number
}

type POSPaymentMethod = 'cash' | 'card_at_counter' | 'mobile_money'

const paymentMethods: { value: POSPaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card_at_counter', label: 'Card at counter' },
  { value: 'mobile_money', label: 'Mobile money' },
]

export function POSPage({
  token,
  notify,
}: {
  token: string
  notify: (message: string) => void
}) {
  const [activeTab, setActiveTab] = useState<'sale' | 'reservations'>('sale')
  const [products, setProducts] = useState<POSProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [cart, setCart] = useState<Record<number, CartLine>>({})
  const [cartOpen, setCartOpen] = useState(false)
  const [cartAnnouncement, setCartAnnouncement] = useState('')
  const [guestName, setGuestName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<POSPaymentMethod>('cash')
  const [transactionReference, setTransactionReference] = useState('')
  const [saving, setSaving] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [completedSale, setCompletedSale] = useState<POSCheckoutResponse | null>(null)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [scanCode, setScanCode] = useState('')
  const [scanLoading, setScanLoading] = useState(false)
  const [scanPopup, setScanPopup] = useState<POSResolveResponse | null>(null)
  const [scanQuantity, setScanQuantity] = useState(1)
  const [individualIdentifiers, setIndividualIdentifiers] = useState<string[]>([])
  const [individualIdentifierProducts, setIndividualIdentifierProducts] = useState<Record<string, number>>({})
  const scanInputRef = useRef<HTMLInputElement>(null)
  const scanVideoRef = useRef<HTMLVideoElement>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const cameraControlsRef = useRef<IScannerControls | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    api.posCatalog(token)
      .then(({ products: catalog }) => {
        if (!active) return
        setProducts(catalog)
        setCatalogError('')
      })
      .catch((error: unknown) => {
        if (!active) return
        setCatalogError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Could not load products for sale.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    if (!cartOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setCartOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [cartOpen, saving])

  useEffect(() => {
    if (!loading && activeTab === 'sale' && !cameraOpen) {
      scanInputRef.current?.focus()
    }
  }, [activeTab, cameraOpen, loading])

  const categories = useMemo(
    () => [...new Set(products.map((product) => product.category_name))].sort(),
    [products],
  )
  const visibleProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return products.filter((product) => {
      if (category !== 'all' && product.category_name !== category) return false
      if (!query) return true
      return [
        product.name,
        product.category_name,
        product.sku,
        product.barcode,
      ].some((value) => value.toLocaleLowerCase().includes(query))
    })
  }, [category, products, search])
  const cartLines = Object.values(cart)
  const cartItemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0)
  const total = cartLines.reduce(
    (sum, line) => sum + line.product.price_ugx * line.quantity,
    0,
  )

  const setQuantity = (product: POSProduct, quantity: number) => {
    const nextQuantity = Math.min(quantity, 99)
    if (nextQuantity <= 0) {
      setIndividualIdentifiers((current) =>
        current.filter((identifier) => individualIdentifierProducts[identifier] !== product.id),
      )
    }
    setCart((current) => {
      const next = { ...current }
      if (nextQuantity <= 0) {
        delete next[product.id]
      } else {
        next[product.id] = { product, quantity: nextQuantity }
      }
      return next
    })
    setCartAnnouncement(
      nextQuantity <= 0
        ? `${product.name} removed from the cart.`
        : `${product.name}, quantity ${nextQuantity}, in the cart.`,
    )
    setCompletedSale(null)
    setCheckoutError('')
  }

  const resolveScan = async (code = scanCode) => {
    const normalized = code.trim()
    if (!normalized) return
    setScanLoading(true)
    setCheckoutError('')
    try {
      const result = await api.posResolve(token, normalized)
      if (
        result.type === 'individual'
        && individualIdentifiers.includes(result.identifier)
      ) {
        setCheckoutError('This individual item is already in the current transaction.')
        return
      }
      setScanQuantity(1)
      setScanPopup(result)
    } catch (error) {
      setCheckoutError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Could not recognize this code.',
      )
    } finally {
      setScanLoading(false)
      setScanCode('')
      window.setTimeout(() => scanInputRef.current?.focus(), 50)
    }
  }

  useEffect(() => {
    if (!cameraOpen) return
    const video = scanVideoRef.current
    if (!video) {
      setCheckoutError('Could not initialize the camera preview.')
      setCameraOpen(false)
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
          (result, error, scannerControls) => {
            controls = scannerControls
            cameraControlsRef.current = scannerControls
            if (stopped) {
              scannerControls.stop()
              return
            }
            if (result) {
              stopped = true
              scannerControls.stop()
              cameraControlsRef.current = null
              setCameraOpen(false)
              void resolveScan(result.getText())
            } else if (
              error
              && !['NotFoundException', 'ChecksumException', 'FormatException']
                .includes(error.getKind())
            ) {
              stopped = true
              scannerControls.stop()
              cameraControlsRef.current = null
              setCheckoutError(error.message || 'Camera scanning failed.')
              setCameraOpen(false)
            }
          },
        )
        cameraControlsRef.current = controls
        if (stopped) controls.stop()
      } catch (error: unknown) {
        if (stopped) return
        stopped = true
        cameraControlsRef.current?.stop()
        cameraControlsRef.current = null
        setCheckoutError(
          error instanceof Error ? error.message : 'Could not start the camera.',
        )
        setCameraOpen(false)
      }
    }
    void startReader()

    return () => {
      stopped = true
      controls?.stop()
      cameraControlsRef.current?.stop()
      cameraControlsRef.current = null
    }
  }, [cameraOpen])

  const startCameraScan = () => {
    setCheckoutError('')
    setCameraOpen(true)
  }

  const addResolvedProduct = () => {
    if (!scanPopup) return
    if (
      scanPopup.type === 'individual'
      && individualIdentifiers.includes(scanPopup.identifier)
    ) {
      setCheckoutError('This individual item is already in the current transaction.')
      return
    }
    setQuantity(scanPopup.product, (cart[scanPopup.product.id]?.quantity ?? 0) + scanQuantity)
    if (scanPopup.type === 'individual') {
      setIndividualIdentifiers((current) => [...current, scanPopup.identifier])
      setIndividualIdentifierProducts((current) => ({
        ...current,
        [scanPopup.identifier]: scanPopup.product.id,
      }))
    }
    setScanPopup(null)
    setScanQuantity(1)
  }

  const checkout = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (cartLines.length === 0) {
      setCheckoutError('Add at least one product before completing the sale.')
      return
    }
    setSaving(true)
    setCheckoutError('')
    try {
      const sale = await api.posCheckout(token, {
        guest_name: guestName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        payment_method: paymentMethod,
        idempotency_key: `POS-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`,
        transaction_reference: paymentMethod === 'mobile_money'
          ? transactionReference.trim()
          : '',
        individual_identifiers: individualIdentifiers,
        items: cartLines.map(({ product, quantity }) => ({
          product: product.slug,
          quantity,
        })),
      })
      setCompletedSale(sale)
      setCart({})
      setIndividualIdentifiers([])
      setIndividualIdentifierProducts({})
      setCartAnnouncement('Sale completed. The cart is now empty.')
      setTransactionReference('')
      notify(
        `Sale ${sale.order.number} completed. Receipt ${sale.payment.receipt_number} is ready.`,
      )
    } catch (error) {
      setCheckoutError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Could not complete this sale.',
      )
    } finally {
      setSaving(false)
    }
  }

  const downloadReceipt = async () => {
    if (!completedSale) return
    setReceiptLoading(true)
    setCheckoutError('')
    try {
      const file = await api.downloadPaymentReceipt(token, completedSale.payment.id)
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = `${completedSale.payment.receipt_number}.pdf`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setCheckoutError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Could not download the receipt.',
      )
    } finally {
      setReceiptLoading(false)
    }
  }

  return (
    <div className="pos-page">
      <PageHeading
        eyebrow="COUNTER SALES"
        title="Point of Sale"
        description="Sell menu products at the counter and manage guest reservations in one workspace."
      />
      <div className="pos-tabs" role="tablist" aria-label="Point of Sale workspace">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sale'}
          className={activeTab === 'sale' ? 'pos-tab pos-tab-active' : 'pos-tab'}
          onClick={() => setActiveTab('sale')}
        >
          <ShoppingBag size={16} /> Counter sale
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reservations'}
          className={activeTab === 'reservations' ? 'pos-tab pos-tab-active' : 'pos-tab'}
          onClick={() => {
            setCartOpen(false)
            setActiveTab('reservations')
          }}
        >
          Reservations
        </button>
      </div>

      {activeTab === 'reservations' ? (
        <ReservationsPage token={token} notify={notify} embedded />
      ) : (
        <div className="pos-workspace">
          {cameraOpen && (
            <div className="pos-camera-preview">
              <video ref={scanVideoRef} muted playsInline />
              <button
                type="button"
                className="button button-small"
                onClick={() => setCameraOpen(false)}
              >
                Stop camera
              </button>
            </div>
          )}
          {checkoutError && !cartOpen && !scanPopup && (
            <div className="pos-error" role="alert">{checkoutError}</div>
          )}
          <section className="pos-catalog">
            <div className="pos-catalog-toolbar">
              <div className="pos-scan-controls">
                <label className="pos-search">
                  <Search size={17} aria-hidden="true" />
                  <input
                    ref={scanInputRef}
                    value={scanCode}
                    onChange={(event) => setScanCode(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void resolveScan()
                      }
                    }}
                    placeholder="Scan barcode or QR"
                    aria-label="Scan barcode or QR"
                  />
                </label>
                <button
                  type="button"
                  className="button button-primary pos-scan-button"
                  disabled={scanLoading}
                  onClick={() => void resolveScan()}
                >
                  {scanLoading ? 'Scanning…' : 'Scan product'}
                </button>
                <button
                  type="button"
                  className="button pos-camera-button"
                  onClick={startCameraScan}
                >
                  Camera
                </button>
              </div>
              <label className="pos-search">
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search or scan a barcode"
                  aria-label="Search products"
                />
              </label>
              <label className="pos-category">
                <span>Category</span>
                <select value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="all">All categories</option>
                  {categories.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
            </div>
            {loading ? (
              <div className="pos-empty-state" role="status">Loading products…</div>
            ) : catalogError ? (
              <div className="pos-error" role="alert">{catalogError}</div>
            ) : visibleProducts.length === 0 ? (
              <div className="pos-empty-state">
                {products.length === 0
                  ? 'No available products are configured for sale.'
                  : 'No products match your search.'}
              </div>
            ) : (
              <div className="pos-product-grid">
                {visibleProducts.map((product) => (
                  <article
                    className={cart[product.id] ? 'pos-product-card pos-product-card-added' : 'pos-product-card'}
                    key={product.id}
                  >
                    {product.image_url ? (
                      <img src={product.image_url} alt="" loading="lazy" />
                    ) : (
                      <div className="pos-product-image-placeholder" aria-hidden="true">
                        <ShoppingBag size={22} />
                      </div>
                    )}
                    <div className="pos-product-info">
                      <span>{product.category_name}</span>
                      <h2>{product.name}</h2>
                      <strong>{formatUGX(product.price_ugx)}</strong>
                      <div className="pos-product-actions">
                        <div
                          className="pos-product-quantity-control"
                          role="group"
                          aria-label={`${product.name} quantity`}
                        >
                          <button
                            type="button"
                            aria-label={`Remove one ${product.name}`}
                            disabled={!cart[product.id] || cart[product.id].quantity <= 1}
                            onClick={() => setQuantity(product, (cart[product.id]?.quantity ?? 0) - 1)}
                          >
                            <Minus size={15} aria-hidden="true" />
                          </button>
                          <span>{cart[product.id]?.quantity ?? 0}</span>
                          <button
                            type="button"
                            aria-label={`Add one ${product.name}`}
                            disabled={(cart[product.id]?.quantity ?? 0) >= 99}
                            onClick={() => setQuantity(product, (cart[product.id]?.quantity ?? 0) + 1)}
                          >
                            <Plus size={15} aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          className="button button-primary pos-product-add"
                          disabled={(cart[product.id]?.quantity ?? 0) >= 99}
                          onClick={() => setQuantity(product, (cart[product.id]?.quantity ?? 0) + 1)}
                        >
                          <ShoppingCart size={15} aria-hidden="true" />
                          Add to cart
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {scanPopup && (
            <Modal
              title={scanPopup.product.name}
              subtitle={scanPopup.type === 'individual'
                ? `Individual item ${scanPopup.identifier}`
                : 'Product identification'}
              onClose={() => {
                setScanPopup(null)
                window.setTimeout(() => scanInputRef.current?.focus(), 50)
              }}
              className="pos-scan-modal"
            >
              <div className="pos-scan-product">
                {scanPopup.product.image_url ? (
                  <img src={scanPopup.product.image_url} alt={scanPopup.product.name} />
                ) : (
                  <div className="pos-scan-image-placeholder">
                    <ShoppingBag size={28} />
                  </div>
                )}
                <div className="pos-scan-details">
                  <span>{scanPopup.product.category_name}</span>
                  <strong>{formatUGX(scanPopup.product.price_ugx)}</strong>
                  <div>SKU: {scanPopup.product.sku || '—'}</div>
                  <div>Barcode: {scanPopup.product.barcode || '—'}</div>
                  <div>Unit: {scanPopup.product.unit_of_measure || 'piece'}</div>
                  {scanPopup.product.stock_quantity != null && (
                    <div>Available stock: {scanPopup.product.stock_quantity}</div>
                  )}
                  {scanPopup.type === 'individual' && (
                    <>
                      <div>Status: {scanPopup.status}</div>
                      {scanPopup.batch_number && <div>Batch: {scanPopup.batch_number}</div>}
                      {scanPopup.expiry_date && <div>Expiry: {scanPopup.expiry_date}</div>}
                    </>
                  )}
                </div>
              </div>
              <div className="pos-scan-actions">
                {scanPopup.type === 'product' && (
                  <div className="pos-scan-quantity">
                    <button type="button" onClick={() => setScanQuantity((value) => Math.max(1, value - 1))}>−</button>
                    <span>{scanQuantity}</span>
                    <button type="button" onClick={() => setScanQuantity((value) => Math.min(99, value + 1))}>+</button>
                  </div>
                )}
                <button type="button" className="button" onClick={() => setScanPopup(null)}>Cancel</button>
                <button type="button" className="button button-primary" onClick={addResolvedProduct}>
                  <ShoppingCart size={16} /> Add to cart
                </button>
              </div>
            </Modal>
          )}

          {cartOpen && (
            <div
              className="pos-cart-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) setCartOpen(false)
              }}
            >
              <aside
                className="pos-checkout pos-cart-drawer"
                id="pos-cart-drawer"
                role="dialog"
                aria-modal="true"
                aria-labelledby="pos-cart-title"
              >
                <div className="pos-checkout-heading">
                  <div>
                    <span className="eyebrow">CURRENT SALE</span>
                    <h2 id="pos-cart-title">Your cart</h2>
                  </div>
                  <div className="pos-cart-heading-actions">
                    <span className="pos-cart-count">
                      {cartItemCount} {cartItemCount === 1 ? 'item' : 'items'}
                    </span>
                    <button
                      type="button"
                      className="pos-cart-close"
                      aria-label="Close cart"
                      disabled={saving}
                      onClick={() => setCartOpen(false)}
                    >
                      <X size={19} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {cartLines.length === 0 ? (
                  <div className="pos-cart-empty">Add products to start a counter sale.</div>
                ) : (
                  <div className="pos-cart-lines">
                    {cartLines.map(({ product, quantity }) => (
                      <div className="pos-cart-line" key={product.id}>
                        {product.image_url ? (
                          <img className="pos-cart-product-image" src={product.image_url} alt="" />
                        ) : (
                          <div className="pos-cart-product-image pos-cart-product-placeholder" aria-hidden="true">
                            <ShoppingBag size={18} />
                          </div>
                        )}
                        <div className="pos-cart-product">
                          <strong>{product.name}</strong>
                          <span>{formatUGX(product.price_ugx)} each</span>
                        </div>
                        <div className="pos-cart-line-footer">
                          <div
                            className="pos-quantity-control"
                            role="group"
                            aria-label={`${product.name} quantity`}
                          >
                            <button
                              type="button"
                              aria-label={`Remove one ${product.name}`}
                              disabled={quantity <= 1}
                              onClick={() => setQuantity(product, quantity - 1)}
                            >
                              <Minus size={14} aria-hidden="true" />
                            </button>
                            <span>{quantity}</span>
                            <button
                              type="button"
                              aria-label={`Add one ${product.name}`}
                              disabled={quantity >= 99}
                              onClick={() => setQuantity(product, quantity + 1)}
                            >
                              <Plus size={14} aria-hidden="true" />
                            </button>
                          </div>
                          <strong className="pos-line-total">
                            {formatUGX(product.price_ugx * quantity)}
                          </strong>
                        </div>
                        <button
                          type="button"
                          className="pos-remove-line"
                          aria-label={`Remove ${product.name} from sale`}
                          onClick={() => setQuantity(product, 0)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pos-total-row">
                  <span>Total due</span>
                  <strong>{formatUGX(total)}</strong>
                </div>

                {completedSale && (
                  <div className="pos-sale-complete" role="status">
                    <strong>Sale completed</strong>
                    <span>{completedSale.order.number} · Receipt {completedSale.payment.receipt_number}</span>
                    <button
                      type="button"
                      className="button button-outline button-small"
                      disabled={receiptLoading}
                      onClick={() => void downloadReceipt()}
                    >
                      <Printer size={15} /> {receiptLoading ? 'Preparing…' : 'Download receipt'}
                    </button>
                  </div>
                )}

                <form className="pos-checkout-form" onSubmit={(event) => void checkout(event)}>
                  <div className="pos-customer-fields">
                    <FormField label="Customer name">
                      <input
                        value={guestName}
                        onChange={(event) => setGuestName(event.target.value)}
                        maxLength={120}
                        placeholder="Walk-in customer"
                      />
                    </FormField>
                    <FormField label="Phone (optional)">
                      <input
                        type="tel"
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        maxLength={40}
                      />
                    </FormField>
                    <FormField label="Email (optional)">
                      <input
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </FormField>
                  </div>
                  <FormField label="Payment method">
                    <select
                      value={paymentMethod}
                      onChange={(event) => setPaymentMethod(event.target.value as POSPaymentMethod)}
                    >
                      {paymentMethods.map((method) => (
                        <option key={method.value} value={method.value}>{method.label}</option>
                      ))}
                    </select>
                  </FormField>
                  {paymentMethod === 'mobile_money' && (
                    <FormField label="Mobile-money transaction reference">
                      <input
                        required
                        maxLength={120}
                        value={transactionReference}
                        onChange={(event) => setTransactionReference(event.target.value)}
                      />
                    </FormField>
                  )}
                  {checkoutError && <div className="pos-error" role="alert">{checkoutError}</div>}
                  <button
                    type="submit"
                    className="button button-primary pos-complete-button"
                    disabled={saving || loading || cartLines.length === 0}
                  >
                    {saving ? 'Completing sale…' : 'Complete sale'}
                  </button>
                  <p className="pos-ledger-note">
                    Successful sales create a paid order, issue a receipt, and post stock consumption to the inventory ledger.
                  </p>
                </form>
              </aside>
            </div>
          )}
        </div>
      )}
      {activeTab === 'sale' && (
        <>
          <div className="pos-cart-announcement" role="status" aria-live="polite">
            {cartAnnouncement}
          </div>
          <button
            type="button"
            className="pos-floating-cart"
            aria-label={`Open cart, ${cartItemCount} ${cartItemCount === 1 ? 'item' : 'items'}, total ${formatUGX(total)}`}
            title={`Cart: ${cartItemCount} ${cartItemCount === 1 ? 'item' : 'items'} · ${formatUGX(total)}`}
            aria-expanded={cartOpen}
            aria-controls={cartOpen ? 'pos-cart-drawer' : undefined}
            onClick={() => setCartOpen(true)}
          >
            <ShoppingCart size={25} strokeWidth={2.2} aria-hidden="true" />
            <span className="pos-floating-cart-count" aria-hidden="true">{cartItemCount}</span>
          </button>
        </>
      )}
    </div>
  )
}
