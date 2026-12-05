import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { ApiError, api } from '../api'
import type { Category, Product, ProductInput } from '../types'
import {
  EmptyState,
  ErrorState,
  FormActions,
  FormField,
  LoadingState,
  Modal,
  PageHeading,
} from '../components/ui'
import { optimizeImage } from '../image'
import { formatUGX } from '../utils'

type ProductDraft = Omit<ProductInput, 'price_ugx' | 'sort_order'> & {
  price_ugx: string
  sort_order: string
}

const blankProduct = (categoryIds: number[] = []): ProductDraft => ({
  name: '',
  category_id: categoryIds[0] ?? 0,
  category_ids: categoryIds,
  description: '',
  price_ugx: '',
  image_url: '',
  is_available: true,
  is_featured: false,
  sort_order: '',
})

export function ProductsPage({
  token,
  notify,
  categoryFilterId,
  onClearCategoryFilter,
}: {
  token: string
  notify: (message: string) => void
  categoryFilterId: number | null
  onClearCategoryFilter: () => void
}) {
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState<Product | null>(null)
  const [editing, setEditing] = useState<Product | null>(null)
  const [draft, setDraft] = useState<ProductDraft>(blankProduct())
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [formError, setFormError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [imageError, setImageError] = useState('')
  const [imageProcessing, setImageProcessing] = useState(false)
  const [imageDropActive, setImageDropActive] = useState(false)
  const [imagePreview, setImagePreview] = useState('')
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [categorySearch, setCategorySearch] = useState('')
  const [expandedCategories, setExpandedCategories] = useState<Set<number>>(new Set())
  const imageInput = useRef<HTMLInputElement>(null)
  const imageRequestId = useRef(0)
  const imagePreviewObjectUrl = useRef('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [result, setResult] = useState<{
    key: string
    products?: Product[]
    categories?: Category[]
    error?: string
  } | null>(null)
  const requestKey = `${token}`
  const products = result?.key === requestKey ? result.products ?? [] : []
  const categories = result?.key === requestKey ? result.categories ?? [] : []
  const loading = result?.key !== requestKey
  const error = result?.key === requestKey ? result.error ?? '' : ''

  const clearLocalImagePreview = () => {
    if (imagePreviewObjectUrl.current) {
      URL.revokeObjectURL(imagePreviewObjectUrl.current)
      imagePreviewObjectUrl.current = ''
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([api.products(token), api.categories(token)])
      .then(([productRows, categoryRows]) => {
        if (active) {
          setResult({
            key: requestKey,
            products: productRows,
            categories: categoryRows,
          })
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setResult({
            key: requestKey,
            error: requestError instanceof Error ? requestError.message : 'Could not load menu products.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [token, requestKey, refreshKey])

  const openNew = () => {
    imageRequestId.current += 1
    setImageProcessing(false)
    clearLocalImagePreview()
    setImagePreview('')
    setSelectedImage(null)
    setEditing(null)
    const defaultCategory = categories.find((category) => category.parent === null) ?? categories[0]
    setDraft(blankProduct(defaultCategory ? [defaultCategory.id] : []))
    setCategorySearch('')
    setExpandedCategories(
      new Set(categories.filter((category) => category.parent === null).map((category) => category.id)),
    )
    setFormError('')
    setImageError('')
    setModalOpen(true)
  }

  const openEdit = (product: Product) => {
    imageRequestId.current += 1
    setImageProcessing(false)
    clearLocalImagePreview()
    setImagePreview(product.image_url)
    setSelectedImage(null)
    setEditing(product)
    const assignedCategoryIds = product.category_ids?.length
      ? product.category_ids
      : [product.category_id]
    setDraft({
      name: product.name,
      category_id: product.category_id,
      category_ids: assignedCategoryIds,
      description: product.description,
      price_ugx: product.price_ugx === 0 ? '' : String(product.price_ugx),
      image_url: product.image_url,
      is_available: product.is_available,
      is_featured: product.is_featured,
      sort_order: product.sort_order === 0 ? '' : String(product.sort_order),
    })
    setCategorySearch('')
    setExpandedCategories(new Set(
      categories
        .filter((category) => category.parent === null)
        .filter((category) =>
          assignedCategoryIds.includes(category.id)
          || categories.some((child) =>
            child.parent === category.id && assignedCategoryIds.includes(child.id),
          ),
        )
        .map((category) => category.id),
    ))
    setFormError('')
    setImageError('')
    setModalOpen(true)
  }

  const selectProductImage = async (file?: File) => {
    if (!file) return
    const requestId = ++imageRequestId.current
    setImageError('')
    setImageProcessing(true)
    try {
      const optimizedImage = await optimizeImage(file, 'product-image')
      if (requestId === imageRequestId.current) {
        clearLocalImagePreview()
        const previewUrl = URL.createObjectURL(optimizedImage)
        imagePreviewObjectUrl.current = previewUrl
        setImagePreview(previewUrl)
        setSelectedImage(optimizedImage)
      }
    } catch (imageProcessingError) {
      if (requestId === imageRequestId.current) {
        setImageError(
          imageProcessingError instanceof Error
            ? imageProcessingError.message
            : 'Could not process this image.',
        )
      }
    } finally {
      if (requestId === imageRequestId.current) setImageProcessing(false)
    }
  }

  const closeEditor = () => {
    imageRequestId.current += 1
    setImageProcessing(false)
    clearLocalImagePreview()
    setImagePreview('')
    setSelectedImage(null)
    setModalOpen(false)
  }

  const handleImageDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setImageDropActive(false)
    void selectProductImage(event.dataTransfer.files[0])
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (imageProcessing) {
      setFormError('Wait for the image to finish optimizing before saving.')
      return
    }
    if (!draft.price_ugx.trim()) {
      setFormError('Enter a product price.')
      return
    }
    if (!draft.category_ids.length) {
      setFormError('Select at least one menu category.')
      return
    }

    const productInput: ProductInput = {
      ...draft,
      category_id: draft.category_ids.includes(draft.category_id)
        ? draft.category_id
        : draft.category_ids[0],
      category_ids: draft.category_ids,
      price_ugx: Number(draft.price_ugx),
      sort_order: draft.sort_order.trim() ? Number(draft.sort_order) : 0,
    }
    if (!Number.isFinite(productInput.price_ugx) || !Number.isFinite(productInput.sort_order)) {
      setFormError('Enter valid numbers for price and display order.')
      return
    }

    setSaving(true)
    setFormError('')
    try {
      await api.saveProduct(token, productInput, editing?.id, selectedImage ?? undefined)
      closeEditor()
      setRefreshKey((value) => value + 1)
      notify(editing ? 'Menu item updated.' : 'Menu item created.')
    } catch (requestError) {
      setFormError(
        requestError instanceof ApiError
          ? requestError.message
          : 'Could not save this menu item.',
      )
    } finally {
      setSaving(false)
    }
  }

  const deleteProduct = async () => {
    if (!deleteConfirmation) return
    const product = deleteConfirmation
    setDeletingId(product.id)
    setDeleteError('')
    try {
      await api.deleteProduct(token, product.id)
      setDeleteConfirmation(null)
      setRefreshKey((value) => value + 1)
      notify(`Menu item "${product.name}" deleted.`)
    } catch (requestError) {
      setDeleteError(
        requestError instanceof Error ? requestError.message : 'Could not delete this menu item.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  const visibleProducts = products.filter((product) => {
    const matchesSearch = `${product.name} ${product.category_name} ${(product.categories ?? [])
      .map((category) => category.name)
      .join(' ')}`.toLowerCase().includes(search.toLowerCase())
    if (!matchesSearch || categoryFilterId === null) return matchesSearch
    const selectedCategory = categories.find((category) => category.id === categoryFilterId)
    const categoryIds = selectedCategory?.parent === null
      ? [
          categoryFilterId,
          ...categories
            .filter((category) => category.parent === categoryFilterId)
            .map((category) => category.id),
        ]
      : [categoryFilterId]
    return (product.category_ids ?? [product.category_id]).some((id) => categoryIds.includes(id))
  })

  const toggleCategoryAssignment = (categoryId: number, selected: boolean) => {
    setDraft((current) => {
      const next = new Set(current.category_ids)
      if (selected) next.add(categoryId)
      else next.delete(categoryId)
      const categoryIds = Array.from(next)
      return {
        ...current,
        category_ids: categoryIds,
        category_id: categoryIds.includes(current.category_id)
          ? current.category_id
          : categoryIds[0] ?? 0,
      }
    })
  }

  const toggleCategoryExpansion = (categoryId: number) => {
    setExpandedCategories((current) => {
      const next = new Set(current)
      if (next.has(categoryId)) next.delete(categoryId)
      else next.add(categoryId)
      return next
    })
  }

  return (
    <div className="menu-page">
      <div className="compact-action-heading">
        <PageHeading
          eyebrow="MENU MANAGEMENT"
          title="Menu products"
          description="Keep food and drinks up to date for your Odoo storefront."
          action={
            <button type="button" className="button button-primary" onClick={openNew}>
              <Plus size={17} /> Add product
            </button>
          }
        />
      </div>
      <div className="toolbar menu-toolbar">
        <form className="search-form product-search" onSubmit={(event) => event.preventDefault()}>
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search menu"
            aria-label="Search menu products"
          />
        </form>
        <span className="toolbar-count">{visibleProducts.length} menu items</span>
      </div>
      {categoryFilterId !== null && (
        <div className="menu-category-filter">
          Showing items for {categories.find((category) => category.id === categoryFilterId)?.name ?? 'selected category'}
          <button type="button" onClick={onClearCategoryFilter}>
            Clear filter <X size={13} />
          </button>
        </div>
      )}
      {deleteError && !deleteConfirmation && <div className="form-error" role="alert">{deleteError}</div>}
      {categories.length === 0 && !loading && (
        <div className="info-banner">
          Add a category first, then you can create products in that menu section.
        </div>
      )}
      {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}
      {loading ? (
        <>
          <LoadingState label="Loading the menu…" />
        </>
      ) : visibleProducts.length ? (
        <div className="menu-product-grid">
          {visibleProducts.map((product) => (
            <article className="menu-product-card" key={product.id}>
              <div className="menu-product-image">
                {product.image_url ? (
                  <img src={product.image_url} alt={product.name} loading="lazy" />
                ) : (
                  <div className="menu-product-placeholder">
                    <UtensilsCrossed size={25} />
                  </div>
                )}
                <div className="menu-product-badges">
                  {product.is_featured && <span className="menu-featured-badge">Featured</span>}
                  <span className={`menu-availability ${product.is_available ? 'is-available' : 'is-hidden'}`}>
                    <span />
                    {product.is_available ? 'Available' : 'Hidden'}
                  </span>
                </div>
              </div>
              <div className="menu-product-content">
                <span className="menu-product-category">
                  {(product.categories?.map((category) => category.name).join(' · ') || product.category_name)}
                </span>
                <h2>{product.name}</h2>
                <p>{product.description || 'No description added.'}</p>
                <div className="menu-product-footer">
                  <strong>{formatUGX(product.price_ugx)}</strong>
                  <button
                    type="button"
                    className="button button-outline button-small menu-edit-button"
                    aria-label={`Edit ${product.name}`}
                    onClick={() => openEdit(product)}
                  >
                    <Pencil size={14} />
                    Edit
                  </button>
                  <button
                    type="button"
                    className="button button-outline button-small button-danger menu-edit-button"
                    aria-label={`Delete ${product.name}`}
                    disabled={deletingId === product.id}
                    onClick={() => {
                      setDeleteError('')
                      setDeleteConfirmation(product)
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel">
          <EmptyState
            title={search ? 'No matching products' : 'Your menu is ready to grow'}
            description={search ? 'Try another search term.' : 'Create the first product for your guests.'}
          />
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Edit menu item' : 'Add a menu item'}
          subtitle="Changes appear on the storefront menu."
          onClose={closeEditor}
        >
          <form onSubmit={save} className="editor-form">
            <div className="form-field product-image-field">
              <span>Product image</span>
              <div
                className={`image-upload${imageDropActive ? ' is-dragging' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setImageDropActive(true)
                }}
                onDragLeave={() => setImageDropActive(false)}
                onDrop={handleImageDrop}
              >
                <input
                  ref={imageInput}
                  className="image-upload-input"
                  type="file"
                  accept="image/*"
                  aria-label="Upload product image"
                  onChange={(event) => {
                    void selectProductImage(event.currentTarget.files?.[0])
                    event.currentTarget.value = ''
                  }}
                />
                {imagePreview ? (
                  <div className="image-upload-preview">
                    <img src={imagePreview} alt={`${draft.name || 'Product'} preview`} />
                    <div className="image-upload-copy">
                      <strong>
                        {imageProcessing
                          ? 'Optimizing image…'
                          : selectedImage
                            ? 'Image ready to upload to Cloudinary'
                            : 'Image ready'}
                      </strong>
                      <span>Drag a replacement here or choose another image.</span>
                      <div className="image-upload-actions">
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={() => imageInput.current?.click()}
                        >
                          <ImagePlus size={15} /> Replace image
                        </button>
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={() => {
                            imageRequestId.current += 1
                            setImageProcessing(false)
                            clearLocalImagePreview()
                            setImagePreview('')
                            setSelectedImage(null)
                            setDraft((current) => ({ ...current, image_url: '' }))
                            setImageError('')
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="image-upload-empty">
                    <ImagePlus size={24} />
                    <strong>{imageProcessing ? 'Optimizing image…' : 'Drop an image here'}</strong>
                    <span>or choose a file from your device</span>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => imageInput.current?.click()}
                      disabled={imageProcessing}
                    >
                      Browse images
                    </button>
                    <small>JPG, PNG, or WebP · optimized before saving</small>
                  </div>
                )}
              </div>
              {imageError && <span className="form-error" role="alert">{imageError}</span>}
            </div>
            <FormField label="Product name">
              <input
                autoFocus
                required
                maxLength={120}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="e.g. Lake fish fillet"
              />
            </FormField>
            <section className="menu-category-assignment" aria-label="Menu category assignments">
              <div className="menu-category-assignment-heading">
                <strong>CATEGORIES</strong>
                <span>Select one or more sections</span>
              </div>
              <label className="menu-category-search">
                <Search size={15} />
                <input
                  type="search"
                  value={categorySearch}
                  onChange={(event) => setCategorySearch(event.target.value)}
                  placeholder="Search categories"
                  aria-label="Search categories"
                />
              </label>
              {draft.category_ids.length > 0 && (
                <div className="menu-category-selected">
                  {draft.category_ids.map((categoryId) => {
                    const category = categories.find((row) => row.id === categoryId)
                    if (!category) return null
                    const parent = categories.find((row) => row.id === category.parent)
                    return (
                      <span className="menu-category-selected-chip" key={category.id}>
                        {parent ? `${parent.name} / ` : ''}{category.name}
                        <button
                          type="button"
                          aria-label={`Remove ${category.name}`}
                          onClick={() => toggleCategoryAssignment(category.id, false)}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    )
                  })}
                </div>
              )}
              <div className="menu-category-tree">
                {categories
                  .filter((category) => category.parent === null)
                  .map((parent) => {
                    const children = categories.filter((category) => category.parent === parent.id)
                    const query = categorySearch.trim().toLowerCase()
                    const parentMatches = parent.name.toLowerCase().includes(query)
                    const matchingChildren = children.filter((child) =>
                      !query || parentMatches || child.name.toLowerCase().includes(query),
                    )
                    if (query && !parentMatches && matchingChildren.length === 0) return null
                    const expanded = Boolean(query) || expandedCategories.has(parent.id)
                    return (
                      <div className="menu-category-tree-group" key={parent.id}>
                        <div className="menu-category-tree-row">
                          <button
                            type="button"
                            className="menu-category-expand"
                            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${parent.name}`}
                            aria-expanded={expanded}
                            disabled={children.length === 0}
                            onClick={() => toggleCategoryExpansion(parent.id)}
                          >
                            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </button>
                          <label className="menu-category-option">
                            <input
                              type="checkbox"
                              checked={draft.category_ids.includes(parent.id)}
                              onChange={(event) => toggleCategoryAssignment(parent.id, event.target.checked)}
                            />
                            <span>{parent.name}</span>
                            {!parent.is_visible && <small>Hidden</small>}
                          </label>
                        </div>
                        {expanded && matchingChildren.length > 0 && (
                          <div className="menu-category-tree-children">
                            {matchingChildren.map((child) => (
                              <label className="menu-category-option" key={child.id}>
                                <input
                                  type="checkbox"
                                  checked={draft.category_ids.includes(child.id)}
                                  onChange={(event) => toggleCategoryAssignment(child.id, event.target.checked)}
                                />
                                <span>{child.name}</span>
                                {!child.is_visible && <small>Hidden</small>}
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                {categories.length === 0 && <p className="menu-category-tree-empty">Create a category before assigning menu items.</p>}
              </div>
            </section>
            <div className="form-grid">
              <FormField label="Price (UGX)">
                <input
                  type="number"
                  step="500"
                  required
                  value={draft.price_ugx}
                  onChange={(event) => setDraft({ ...draft, price_ugx: event.target.value })}
                />
              </FormField>
            </div>
            <FormField label="Description">
              <textarea
                rows={3}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                placeholder="A short description for the menu"
              />
            </FormField>
            <div className="form-grid">
              <FormField label="Display order">
                <input
                  type="number"
                  value={draft.sort_order}
                  onChange={(event) => setDraft({ ...draft, sort_order: event.target.value })}
                />
              </FormField>
              <div className="toggle-stack">
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={draft.is_available}
                    onChange={(event) => setDraft({ ...draft, is_available: event.target.checked })}
                  />
                  <span><strong>Available to order</strong><small>Show this product on the menu</small></span>
                </label>
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={draft.is_featured}
                    onChange={(event) => setDraft({ ...draft, is_featured: event.target.checked })}
                  />
                  <span><strong>Featured item</strong><small>Highlight this on the menu</small></span>
                </label>
              </div>
            </div>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormActions
              onCancel={closeEditor}
              saving={saving}
              submitLabel={editing ? 'Save changes' : 'Create product'}
            />
          </form>
        </Modal>
      )}
      {deleteConfirmation && (
        <Modal
          className="product-delete-modal"
          title={`Permanently delete "${deleteConfirmation.name}"?`}
          subtitle="Historical orders and invoices keep their saved item details. Deletion is blocked for active carts, active orders, and customer reviews."
          onClose={() => {
            if (deletingId !== deleteConfirmation.id) {
              setDeleteConfirmation(null)
              setDeleteError('')
            }
          }}
        >
          <div className="product-delete-confirmation">
            <p>This action cannot be undone.</p>
            {deleteError && <div className="form-error" role="alert">{deleteError}</div>}
            <div className="product-delete-actions">
              <button
                type="button"
                className="button button-outline"
                disabled={deletingId === deleteConfirmation.id}
                onClick={() => {
                  setDeleteConfirmation(null)
                  setDeleteError('')
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-danger button-outline"
                disabled={deletingId === deleteConfirmation.id}
                onClick={() => void deleteProduct()}
              >
                <Trash2 size={15} />
                {deletingId === deleteConfirmation.id ? 'Deleting…' : 'Delete menu item'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
