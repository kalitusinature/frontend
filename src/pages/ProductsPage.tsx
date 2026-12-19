import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactElement,
} from 'react'
import {
  AlertTriangle,
  CookingPot,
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
import type {
  InventoryRecipe,
  InventoryRecipeIngredientOption,
} from '../purchasingTypes'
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
import { formatNumber, formatUGX } from '../utils'

type ProductDraft = Omit<ProductInput, 'price_ugx' | 'sort_order'> & {
  price_ugx: string
  sort_order: string
}

type RecipeIngredientDraft = {
  item: string
  quantity: string
}

const blankProduct = (categoryIds: number[] = []): ProductDraft => ({
  name: '',
  category_id: categoryIds[0] ?? 0,
  category_ids: categoryIds,
  description: '',
  price_ugx: '',
  image_url: '',
  is_available: true,
  is_menu_visible: true,
  is_featured: false,
  sort_order: '',
})

function getCategoryBranchIds(categoryId: number, categories: Category[]) {
  const branchIds = new Set<number>([categoryId])
  const pending = [categoryId]
  while (pending.length) {
    const parentId = pending.pop()
    categories
      .filter((category) => category.parent === parentId)
      .forEach((category) => {
        if (!branchIds.has(category.id)) {
          branchIds.add(category.id)
          pending.push(category.id)
        }
      })
  }
  return branchIds
}

function getCategoryNamePath(categoryId: number, categories: Category[]) {
  const names: string[] = []
  let current = categories.find((category) => category.id === categoryId)
  const visited = new Set<number>()
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    names.unshift(current.name)
    current = categories.find((category) => category.id === current?.parent)
  }
  return names.join(' / ')
}

function isCategoryMenuVisible(categoryId: number, categories: Category[]) {
  let current = categories.find((category) => category.id === categoryId)
  const visited = new Set<number>()
  while (current) {
    if (visited.has(current.id)) return false
    if (!current.is_visible) return false
    visited.add(current.id)
    if (current.parent === null) return true
    const parentId = current.parent
    current = categories.find((category) => category.id === parentId)
  }
  return false
}

function isProductOnMenu(product: Product, categories: Category[]) {
  return product.is_menu_visible
    && (product.category_ids ?? [product.category_id]).some((categoryId) =>
      isCategoryMenuVisible(categoryId, categories),
    )
}

export function ProductsPage({
  token,
  notify,
  isSuperuser,
  categoryFilterId,
  onClearCategoryFilter,
  onAddCategory,
}: {
  token: string
  notify: (message: string) => void
isSuperuser: boolean
categoryFilterId: number
  onClearCategoryFilter: () => void
  onAddCategory: (parentId: number | null) => void
}) {
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState<Product | null>(null)
  const [editing, setEditing] = useState<Product | null>(null)
  const [draft, setDraft] = useState<ProductDraft>(blankProduct())
  const [recipeEnabled, setRecipeEnabled] = useState(false)
  const [recipeStage, setRecipeStage] = useState<'confirmed' | 'prepared' | 'completed'>('prepared')
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredientDraft[]>([])
  const [ingredientOptions, setIngredientOptions] = useState<InventoryRecipeIngredientOption[]>([])
  const [ingredientSearch, setIngredientSearch] = useState('')
  const [ingredientSearchLoading, setIngredientSearchLoading] = useState(false)
  const [ingredientSearchError, setIngredientSearchError] = useState('')
  const [recipeLoading, setRecipeLoading] = useState(false)
  const [recipeLoadError, setRecipeLoadError] = useState('')
  const recipeLoadedKey = useRef('')
  const ingredientSearchRequest = useRef(0)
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
  const requestKey = `${token}:${categoryFilterId}`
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
    Promise.all([api.products(token, categoryFilterId), api.categories(token)])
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
  }, [token, categoryFilterId, requestKey, refreshKey])

  const openNew = () => {
    imageRequestId.current += 1
    setImageProcessing(false)
    clearLocalImagePreview()
    setImagePreview('')
    setSelectedImage(null)
    setEditing(null)
    setRecipeEnabled(false)
    setRecipeStage('prepared')
    setRecipeIngredients([{ item: '', quantity: '' }])
    setIngredientOptions([])
    setIngredientSearch('')
    setIngredientSearchLoading(false)
    setIngredientSearchError('')
    setRecipeLoadError('')
    recipeLoadedKey.current = ''
    const defaultCategory = categories.find((category) => category.id === categoryFilterId)
    setDraft(blankProduct(defaultCategory ? [defaultCategory.id] : []))
    setCategorySearch('')
    setExpandedCategories(new Set(categories.map((category) => category.id)))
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
    setRecipeEnabled(Boolean(product.recipe_enabled))
    setRecipeStage(product.stock_deduction_stage ?? 'prepared')
    setRecipeIngredients([{ item: '', quantity: '' }])
    setIngredientOptions([])
    setIngredientSearch('')
    setIngredientSearchLoading(false)
    setIngredientSearchError('')
    setRecipeLoadError('')
    recipeLoadedKey.current = ''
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
      is_menu_visible: product.is_menu_visible,
      is_featured: product.is_featured,
      sort_order: product.sort_order === 0 ? '' : String(product.sort_order),
    })
    setCategorySearch('')
    const expanded = new Set<number>()
    assignedCategoryIds.forEach((categoryId) => {
      let current = categories.find((category) => category.id === categoryId)
      while (current?.parent !== null && current?.parent !== undefined) {
        expanded.add(current.parent)
        current = categories.find((category) => category.id === current?.parent)
      }
    })
    setExpandedCategories(expanded)
    setFormError('')
    setImageError('')
    setModalOpen(true)
  }

  useEffect(() => {
    if (!modalOpen || !recipeEnabled) return
    const key = `${token}:${editing?.id ?? 'new'}`
    if (recipeLoadedKey.current === key) return

    let active = true
    setRecipeLoading(true)
    setRecipeLoadError('')
    Promise.all([
      api.inventoryRecipeIngredientOptions(token),
      editing
        ? api.inventoryRecipes(token, editing.id, true)
        : Promise.resolve([] as InventoryRecipe[]),
    ])
      .then(async ([rows, recipes]) => {
        const recipe = recipes.find((row) => row.product_id === editing?.id)
        const missingIds = recipe
          ? recipe.ingredients
              .map((ingredient) => ingredient.item_id)
              .filter((id) => !rows.some((row) => row.id === id))
          : []
        const selectedRows = missingIds.length
          ? await api.inventoryRecipeIngredientOptions(token, '', missingIds)
          : []
        if (!active) return
        setIngredientOptions([...rows, ...selectedRows])
        if (recipe) {
          setRecipeIngredients(recipe.ingredients.map((ingredient) => ({
            item: String(ingredient.item_id),
            quantity: ingredient.quantity_per_serving ?? ingredient.quantity,
          })))
        } else {
          setRecipeIngredients((current) =>
            current.length ? current : [{ item: '', quantity: '' }],
          )
        }
        recipeLoadedKey.current = key
      })
      .catch((requestError: unknown) => {
        if (active) {
          setRecipeLoadError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load inventory ingredients.',
          )
        }
      })
      .finally(() => {
        if (active) setRecipeLoading(false)
      })
    return () => {
      active = false
    }
  }, [editing, modalOpen, recipeEnabled, token])

  useEffect(() => {
    const query = ingredientSearch.trim()
    if (!modalOpen || !recipeEnabled || !query) return

    let active = true
    const requestId = ++ingredientSearchRequest.current
    const timer = window.setTimeout(() => {
      api.inventoryRecipeIngredientOptions(token, query)
        .then((rows) => {
          if (!active || requestId !== ingredientSearchRequest.current) return
          setIngredientOptions((current) => {
            const merged = new Map(current.map((row) => [row.id, row]))
            rows.forEach((row) => merged.set(row.id, row))
            return Array.from(merged.values())
          })
          setIngredientSearchError('')
        })
        .catch((requestError: unknown) => {
          if (active && requestId === ingredientSearchRequest.current) {
            setIngredientSearchError(
              requestError instanceof Error
                ? requestError.message
                : 'Could not search inventory ingredients.',
            )
          }
        })
        .finally(() => {
          if (active && requestId === ingredientSearchRequest.current) {
            setIngredientSearchLoading(false)
          }
        })
    }, 250)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [ingredientSearch, modalOpen, recipeEnabled, token])

  const updateRecipeIngredient = (
    index: number,
    key: keyof RecipeIngredientDraft,
    value: string,
  ) => {
    setRecipeIngredients((current) => current.map((row, rowIndex) =>
      rowIndex === index
        ? { ...row, [key]: value, ...(key === 'item' ? { quantity: row.quantity || '1' } : {}) }
        : row,
    ))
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
      setFormError('Select at least one product category.')
      return
    }
    if (recipeEnabled && recipeLoadError) {
      setFormError('Resolve the inventory ingredient loading error before saving a recipe.')
      return
    }
    if (recipeEnabled && (
      recipeLoading
      || !recipeIngredients.length
      || recipeIngredients.some((ingredient) =>
        !ingredient.item || !ingredient.quantity || Number(ingredient.quantity) <= 0,
      )
    )) {
      setFormError('Choose each ingredient and enter a quantity greater than zero per serving.')
      return
    }
    if (recipeEnabled) {
      const selectedItems = recipeIngredients.map((ingredient) => ingredient.item)
      if (new Set(selectedItems).size !== selectedItems.length) {
        setFormError('Each ingredient can only be selected once. Increase its quantity instead.')
        return
      }
    }

    const productInput: ProductInput = {
      ...draft,
      recipe_enabled: Boolean(editing?.recipe_enabled && recipeEnabled),
      stock_deduction_stage: recipeStage,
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
      const savedProduct = await api.saveProduct(
        token,
        productInput,
        editing?.id,
        selectedImage ?? undefined,
      )
      if (recipeEnabled) {
        try {
          await api.saveInventoryRecipe(token, {
            product: savedProduct.id,
            name: savedProduct.name,
            serving_size: '1',
            preparation_time_minutes: 0,
            other_cost_ugx: '0',
            wastage_percent: '0',
            stock_deduction_stage: recipeStage,
            ingredients: recipeIngredients.map((ingredient) => {
              const item = ingredientOptions.find(
                (option) => String(option.id) === ingredient.item,
              )
              return {
                item: Number(ingredient.item),
                quantity: ingredient.quantity,
                unit: item?.unit ?? '',
                wastage_percent: '0',
                notes: '',
              }
            }),
          })
        } catch (requestError) {
          setEditing(savedProduct)
          setDraft((current) => ({ ...current, image_url: savedProduct.image_url }))
          setImagePreview(savedProduct.image_url)
          setSelectedImage(null)
          setRefreshKey((value) => value + 1)
          setFormError(
            `Product details were saved, but its recipe was not. Correct the recipe and save again. ${
              requestError instanceof Error ? requestError.message : ''
            }`.trim(),
          )
          return
        }
      }
      closeEditor()
      setRefreshKey((value) => value + 1)
      notify(
        recipeEnabled
          ? `Product ${editing ? 'updated' : 'created'} and recipe saved. Ingredients will be deducted when orders are prepared.`
          : editing ? 'Product updated.' : 'Product created.',
      )
    } catch (requestError) {
      setFormError(
        requestError instanceof ApiError
          ? requestError.message
          : 'Could not save this product.',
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
      notify(`Product "${product.name}" deleted.`)
    } catch (requestError) {
      setDeleteError(
        requestError instanceof Error ? requestError.message : 'Could not delete this product.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  const searchQuery = search.trim().toLowerCase()
  const visibleProducts = products.filter((product) => {
    const assignedCategoryIds = product.category_ids ?? [product.category_id]
    const categorySearchText = assignedCategoryIds
      .map((categoryId) => getCategoryNamePath(categoryId, categories))
      .join(' ')
    const matchesSearch = `${product.name} ${product.category_name} ${categorySearchText} ${(product.categories ?? [])
      .map((category) => category.name)
      .join(' ')}`
      .toLowerCase()
      .includes(searchQuery)
    if (!matchesSearch) return false
    const categoryIds = getCategoryBranchIds(categoryFilterId, categories)
    return assignedCategoryIds.some((id) => categoryIds.has(id))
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

  const categorySearchQuery = categorySearch.trim().toLowerCase()
  function categoryHasSearchMatch(categoryId: number, visited = new Set<number>()): boolean {
    if (visited.has(categoryId)) return false
    visited.add(categoryId)
    if (!categorySearchQuery) return true
    if (getCategoryNamePath(categoryId, categories).toLowerCase().includes(categorySearchQuery)) {
      return true
    }
    return categories
      .filter((category) => category.parent === categoryId)
      .some((category) => categoryHasSearchMatch(category.id, new Set(visited)))
  }

  function renderCategoryTree(parentId: number | null): ReactElement[] {
    return categories
      .filter((category) => category.parent === parentId)
      .filter((category) => categoryHasSearchMatch(category.id))
      .map((category) => {
        const children = categories.filter((row) => row.parent === category.id)
        const expanded = Boolean(categorySearchQuery) || expandedCategories.has(category.id)
        return (
          <div className="menu-category-tree-group" key={category.id}>
            <div className="menu-category-tree-row">
              <button
                type="button"
                className="menu-category-expand"
                aria-label={`${expanded ? 'Collapse' : 'Expand'} ${category.name}`}
                aria-expanded={expanded}
                disabled={children.length === 0}
                onClick={() => toggleCategoryExpansion(category.id)}
              >
                {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              <label className="menu-category-option">
                <input
                  type="checkbox"
                  checked={draft.category_ids.includes(category.id)}
                  onChange={(event) => toggleCategoryAssignment(category.id, event.target.checked)}
                />
                <span>{category.name}</span>
                {!category.is_visible && <small>Hidden</small>}
              </label>
            </div>
            {expanded && children.length > 0 && (
              <div className="menu-category-tree-children">
                {renderCategoryTree(category.id)}
              </div>
            )}
          </div>
        )
      })
  }

  return (
    <div className="menu-page">
      <div className="compact-action-heading">
        <PageHeading
          eyebrow="PRODUCT CATALOG"
          title={`Products · ${categories.find((category) => category.id === categoryFilterId)?.name ?? 'Category'}`}
          description="Manage products assigned to this category and its nested categories."
          action={
            <div className="product-heading-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={onClearCategoryFilter}
              >
                <X size={16} /> Back to categories
              </button>
              <button
                type="button"
                className="button button-outline"
                onClick={() => onAddCategory(categoryFilterId)}
              >
                <Plus size={16} /> Add category
              </button>
              <button type="button" className="button button-primary" onClick={openNew}>
                <Plus size={17} /> Add product
              </button>
            </div>
          }
        />
      </div>
      <div className="toolbar menu-toolbar">
        <form className="search-form product-search" onSubmit={(event) => event.preventDefault()}>
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products or categories"
            aria-label="Search products and categories"
          />
        </form>
        <span className="toolbar-count">
          {visibleProducts.length} of {products.length} products
        </span>
      </div>
      {deleteError && !deleteConfirmation && <div className="form-error" role="alert">{deleteError}</div>}
      {categories.length === 0 && !loading && (
        <div className="info-banner">
          Add a product group or category first to organize your products.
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
                  <span className={`menu-availability ${isProductOnMenu(product, categories) ? 'is-available' : 'is-hidden'}`}>
                    <span />
                    {isProductOnMenu(product, categories) ? 'On menu' : 'Not on menu'}
                  </span>
                </div>
              </div>
              <div className="menu-product-content">
                <span className="menu-product-category">
                  {(product.category_ids ?? [product.category_id])
                    .map((categoryId) => getCategoryNamePath(categoryId, categories))
                    .filter(Boolean)
                    .join(' · ') || product.category_name}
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
            title={search ? 'No matching products' : 'This product group is empty'}
            description={search ? 'Try another product or category name.' : 'Add a product or create a category to organize this group.'}
          />
        </div>
      )}

      {modalOpen && (
        <Modal
          title={editing ? 'Edit product' : 'Add product'}
          subtitle="Choose where this product belongs and whether it appears on the public menu."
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
            <section className="menu-category-assignment" aria-label="Product category assignments">
              <div className="menu-category-assignment-heading">
                <strong>CATEGORIES</strong>
                <span>Select one or more categories at any level</span>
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
                    return (
                      <span className="menu-category-selected-chip" key={category.id}>
                        {getCategoryNamePath(category.id, categories)}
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
                {renderCategoryTree(null)}
                {categories.length === 0 && <p className="menu-category-tree-empty">Create a category before assigning products.</p>}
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
            <section className="product-recipe-setup" aria-label="Recipe and ingredient stock">
              <label className="toggle-row product-recipe-toggle">
                <input
                  type="checkbox"
                  checked={recipeEnabled}
                  onChange={(event) => {
                    setRecipeEnabled(event.target.checked)
                    setIngredientSearchLoading(false)
                    setIngredientSearchError('')
                    setFormError('')
                  }}
                />
                <span>
                  <strong><CookingPot size={16} /> Track ingredients for this product</strong>
                  <small>Select inventory ingredients and quantities used for one serving. Stock is deducted when the order is prepared.</small>
                </span>
              </label>
              {recipeEnabled && (
                <div className="product-recipe-editor">
                  <div className="product-recipe-heading">
                    <div>
                      <strong>Ingredients per serving</strong>
                      <small>Stock quantities use each ingredient’s inventory unit.</small>
                    </div>
                    <FormField label="Deduct stock">
                      <select
                        value={recipeStage}
                        onChange={(event) => setRecipeStage(
                          event.target.value as 'confirmed' | 'prepared' | 'completed',
                        )}
                      >
                        <option value="confirmed">When order is confirmed</option>
                        <option value="prepared">When order is prepared</option>
                        <option value="completed">When order is completed</option>
                      </select>
                    </FormField>
                  </div>
                  <label className="product-recipe-search">
                    <Search size={15} />
                    <input
                      type="search"
                      value={ingredientSearch}
                      onChange={(event) => {
                        setIngredientSearch(event.target.value)
                        setIngredientSearchError('')
                        setIngredientSearchLoading(Boolean(event.target.value.trim()))
                      }}
                      placeholder="Filter ingredients by name or category"
                      aria-label="Filter inventory ingredients"
                    />
                  </label>
                  {ingredientSearchLoading && (
                    <p className="product-recipe-status">Searching inventory ingredients…</p>
                  )}
                  {ingredientSearchError && (
                    <p className="product-recipe-error" role="alert">{ingredientSearchError}</p>
                  )}
                  {recipeLoading ? (
                    <p className="product-recipe-status">Loading inventory ingredients…</p>
                  ) : recipeLoadError ? (
                    <p className="product-recipe-error" role="alert">{recipeLoadError}</p>
                  ) : ingredientOptions.length === 0 ? (
                    <p className="product-recipe-status">No inventory ingredients found. Add stock items under Recipes &amp; Ingredients first.</p>
                  ) : (
                    <div className="product-recipe-rows">
                      {recipeIngredients.map((ingredient, index) => {
                        const selected = ingredientOptions.find(
                          (option) => String(option.id) === ingredient.item,
                        )
                        const query = ingredientSearch.trim().toLowerCase()
                        const options = ingredientOptions.filter((option) =>
                          `${option.name} ${option.sku} ${option.category}`
                            .toLowerCase()
                            .includes(query),
                        )
                        return (
                          <div className="product-recipe-row" key={`recipe-ingredient-${index}`}>
                            <FormField label="Ingredient">
                              <select
                                value={ingredient.item}
                                onChange={(event) => updateRecipeIngredient(index, 'item', event.target.value)}
                                required
                              >
                                <option value="">Select an inventory ingredient</option>
                                {options.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {option.name} · {formatNumber(option.quantity)} {option.unit} available
                                  </option>
                                ))}
                                {selected && !options.some((option) => option.id === selected.id) && (
                                  <option value={selected.id}>
                                    {selected.name} · {formatNumber(selected.quantity)} {selected.unit} available
                                  </option>
                                )}
                              </select>
                              {selected && (
                                <small>{selected.category || 'Uncategorised'} · Unit: {selected.unit}</small>
                              )}
                            </FormField>
                            <FormField label={`Quantity${selected ? ` (${selected.unit})` : ''}`}>
                              <input
                                type="number"
                                min="0.001"
                                step="0.001"
                                value={ingredient.quantity}
                                onChange={(event) => updateRecipeIngredient(index, 'quantity', event.target.value)}
                                required
                              />
                            </FormField>
                            <button
                              type="button"
                              className="product-recipe-remove"
                              aria-label={`Remove ingredient ${index + 1}`}
                              onClick={() => setRecipeIngredients((current) =>
                                current.filter((_, rowIndex) => rowIndex !== index),
                              )}
                              disabled={recipeIngredients.length <= 1}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )
                      })}
                      <button
                        type="button"
                        className="button button-outline product-recipe-add"
                        onClick={() => setRecipeIngredients((current) => [
                          ...current,
                          { item: '', quantity: '' },
                        ])}
                      >
                        <Plus size={15} /> Add ingredient
                      </button>
                    </div>
                  )}
                  {recipeLoadError && (
                    <p className="product-recipe-help">Recipe setup requires permission to view and manage inventory ingredients.</p>
                  )}
                </div>
              )}
            </section>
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
                  <span><strong>Available to order</strong><small>Controls ordering independently from menu visibility.</small></span>
                </label>
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={draft.is_menu_visible}
                    onChange={(event) => setDraft({ ...draft, is_menu_visible: event.target.checked })}
                  />
                  <span><strong>Show on public website</strong><small>Hide it from the Farm page and public menu without deleting the product.</small></span>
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
          className="product-delete-modal danger-modal"
          title={`Permanently delete "${deleteConfirmation.name}"?`}
          subtitle="This cannot be undone. Review the linked-record effects before confirming."
          onClose={() => {
            if (deletingId !== deleteConfirmation.id) {
              setDeleteConfirmation(null)
              setDeleteError('')
            }
          }}
        >
          <div className="product-delete-confirmation">
            <div className="danger-confirmation-notice" role="alert">
              <AlertTriangle size={20} aria-hidden="true" />
              <div>
                <strong>Danger: permanent deletion</strong>
                <p>Linked records will be affected as follows:</p>
              </div>
            </div>
            <ul className="danger-confirmation-list">
              <li>Order and invoice lines keep saved names, quantities, and prices, but lose their product link.</li>
              {isSuperuser ? (
                <>
                  <li>Guest cart entries, customer reviews, review requests, and barcode/QR label records are deleted.</li>
                  <li>If this product has a recipe, the recipe, ingredient links, version history, and cost history are deleted.</li>
                </>
              ) : (
                <li>Active carts, active orders, and customer reviews prevent deletion until those links are cleared.</li>
              )}
              <li>If a managed product image exists, it is removed from image storage.</li>
            </ul>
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
                {deletingId === deleteConfirmation.id ? 'Deleting…' : 'Permanently delete'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
