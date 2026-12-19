import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react'
import { api } from '../api'
import type { Product } from '../types'
import type {
  InventoryRecipe,
  InventoryRecipeDashboard,
  InventoryRecipeIngredientRow,
  InventoryRecipeReport,
} from '../purchasingTypes'
import {
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Modal,
} from '../components/ui'
import { inventoryCategorySuggestions } from '../inventoryCategories'
import { formatNumber, formatUGX } from '../utils'

type RecipeSection = 'overview' | 'recipes' | 'ingredients' | 'costing' | 'usage'

type RecipeIngredientDraft = {
  item: string
  quantity: string
  unit: string
  wastage_percent: string
  notes: string
}

type RecipeDraft = {
  id?: number
  duplicate_from?: number
  product: string
  name: string
  code: string
  description: string
  serving_size: string
  preparation_time_minutes: string
  other_cost_ugx: string
  wastage_percent: string
  preparation_instructions: string
  auto_unavailable_when_insufficient: boolean
  ingredients: RecipeIngredientDraft[]
}

type NewIngredientDraft = {
  name: string
  sku: string
  category: string
  description: string
  unit_of_measure: string
  reorder_level: string
  maximum_stock: string
  reorder_quantity: string
  opening_quantity: string
  opening_unit_cost_ugx: string
  image_url: string
}

const sections: Array<{ id: RecipeSection; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'ingredients', label: 'Ingredients' },
  { id: 'costing', label: 'Recipe Costing' },
  { id: 'usage', label: 'Usage & Reports' },
]

const reportOptions = [
  { id: 'costing', label: 'Recipe Costing Report' },
  { id: 'profitability', label: 'Recipe Profitability Report' },
  { id: 'ingredient_consumption', label: 'Ingredient Consumption Report' },
  { id: 'most_used', label: 'Most Used Ingredients' },
  { id: 'cost_changes', label: 'Ingredient Cost Changes' },
  { id: 'wastage', label: 'Recipe Wastage Report' },
  { id: 'low_stock', label: 'Recipes with Low Stock Ingredients' },
  { id: 'unconfigured', label: 'Unconfigured Menu Products' },
]

const today = () => new Date().toISOString().slice(0, 10)
const monthStart = () => `${today().slice(0, 7)}-01`
const emptyNewIngredient = (): NewIngredientDraft => ({
  name: '',
  sku: '',
  category: 'Ingredients',
  description: '',
  unit_of_measure: 'piece',
  reorder_level: '0',
  maximum_stock: '0',
  reorder_quantity: '0',
  opening_quantity: '',
  opening_unit_cost_ugx: '',
  image_url: '',
})

const emptyDraft = (): RecipeDraft => ({
  product: '',
  name: '',
  code: '',
  description: '',
  serving_size: '1',
  preparation_time_minutes: '0',
  other_cost_ugx: '0',
  wastage_percent: '0',
  preparation_instructions: '',
  auto_unavailable_when_insufficient: false,
  ingredients: [{ item: '', quantity: '', unit: '', wastage_percent: '0', notes: '' }],
})

function IngredientHistorySection({
  eyebrow,
  title,
  count,
  children,
}: {
  eyebrow: string
  title: string
  count: string
  children: ReactNode
}) {
  return (
    <section className="ingredient-history-section">
      <div className="ingredient-history-section-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h3>{title}</h3>
        </div>
        <span className="ingredient-history-count">{count}</span>
      </div>
      {children}
    </section>
  )
}

function recipeDraft(recipe: InventoryRecipe): RecipeDraft {
  return {
    id: recipe.id,
    product: String(recipe.product_id),
    name: recipe.name,
    code: recipe.code,
    description: recipe.description,
    serving_size: recipe.serving_size,
    preparation_time_minutes: String(recipe.preparation_time_minutes),
    other_cost_ugx: recipe.other_cost_ugx,
    wastage_percent: recipe.wastage_percent,
    preparation_instructions: recipe.instructions,
    auto_unavailable_when_insufficient: recipe.auto_unavailable_when_insufficient,
    ingredients: recipe.ingredients.map((ingredient) => ({
      item: String(ingredient.item_id),
      quantity: ingredient.quantity,
      unit: ingredient.unit,
      wastage_percent: ingredient.wastage_percent,
      notes: ingredient.notes ?? '',
    })),
  }
}

export function InventoryRecipesPanel({
  token,
  isSuperuser,
  products,
  refreshKey,
  onRefresh,
  onStockIn,
  notify,
}: {
  token: string
  isSuperuser: boolean
  products: Product[]
  refreshKey: number
  onRefresh: () => void
  onStockIn: (itemId: number) => void
  notify: (message: string) => void
}) {
  const [section, setSection] = useState<RecipeSection>('overview')
  const [recipes, setRecipes] = useState<InventoryRecipe[]>([])
  const [dashboard, setDashboard] = useState<InventoryRecipeDashboard | null>(null)
  const [ingredients, setIngredients] = useState<InventoryRecipeIngredientRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [modalDraft, setModalDraft] = useState<RecipeDraft | null>(null)
  const [recipeStep, setRecipeStep] = useState(0)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [ingredientSearch, setIngredientSearch] = useState('')
  const [showQuickIngredient, setShowQuickIngredient] = useState(false)
  const [showStandaloneIngredient, setShowStandaloneIngredient] = useState(false)
  const [editingIngredientId, setEditingIngredientId] = useState<number | null>(null)
  const [quickIngredient, setQuickIngredient] = useState(emptyNewIngredient)
  const [customIngredientCategory, setCustomIngredientCategory] = useState(false)
  const [ingredientImageFile, setIngredientImageFile] = useState<File | null>(null)
  const [removeIngredientImage, setRemoveIngredientImage] = useState(false)
  const [ingredientSaving, setIngredientSaving] = useState(false)
  const [deletingIngredientId, setDeletingIngredientId] = useState<number | null>(null)
  const [confirmIngredientRemoval, setConfirmIngredientRemoval] = useState(false)
  const [ingredientDeleteError, setIngredientDeleteError] = useState('')
  const [standaloneError, setStandaloneError] = useState('')
  const [selectedRecipe, setSelectedRecipe] = useState<InventoryRecipe | null>(null)
  const [selectedIngredient, setSelectedIngredient] = useState<InventoryRecipeIngredientRow | null>(null)
  const [ingredientUsage, setIngredientUsage] = useState<any>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [scaledServings, setScaledServings] = useState<Record<number, string>>({})
  const [reportType, setReportType] = useState('costing')
  const [reportRange, setReportRange] = useState('month')
  const [reportStart, setReportStart] = useState(monthStart())
  const [reportEnd, setReportEnd] = useState(today())
  const [reportProduct, setReportProduct] = useState('')
  const [reportCategory, setReportCategory] = useState('')
  const [reportData, setReportData] = useState<InventoryRecipeReport | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')
  const [exporting, setExporting] = useState('')
  const [ingredientImagePreview, setIngredientImagePreview] = useState('')

  const ingredientCategoryOptions = useMemo(() => {
    const categories = [
      ...inventoryCategorySuggestions,
      ...ingredients.map((ingredient) => ingredient.category?.trim() ?? '').filter(Boolean),
    ]
    return categories.reduce<string[]>((options, category) => {
      if (!options.some((existing) => existing.toLowerCase() === category.toLowerCase())) {
        options.push(category)
      }
      return options
    }, [])
  }, [ingredients])

  const updateIngredientCategory = (value: string) => {
    const isCustom = value === '__custom__'
    setCustomIngredientCategory(isCustom)
    setQuickIngredient((current) => ({
      ...current,
      category: isCustom ? '' : value,
    }))
  }

  const openingStockError = () => {
    const quantity = Number(quickIngredient.opening_quantity)
    if (!quickIngredient.opening_quantity.trim() || !Number.isFinite(quantity) || quantity <= 0) {
      return 'Enter an opening quantity greater than zero.'
    }
    const unitCost = Number(quickIngredient.opening_unit_cost_ugx)
    if (!quickIngredient.opening_unit_cost_ugx.trim() || !Number.isFinite(unitCost) || unitCost < 0) {
      return 'Enter a valid unit purchase cost (zero or more).'
    }
    return ''
  }

  useEffect(() => {
    if (!ingredientImageFile) {
      setIngredientImagePreview('')
      return
    }

    const previewUrl = URL.createObjectURL(ingredientImageFile)
    setIngredientImagePreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [ingredientImageFile])

  const menuProducts = useMemo(
    () => products.filter(
      (product) =>
        product.allow_sales !== false
        && (!product.product_type || ['sellable', 'composite'].includes(product.product_type)),
    ),
    [products],
  )

  const loadData = async () => {
    setLoading(true)
    setError('')
    try {
      const [recipeRows, dashboardData, ingredientRows] = await Promise.all([
        api.inventoryRecipes(token),
        api.inventoryRecipeDashboard(token),
        api.inventoryRecipeIngredients(token),
      ])
      setRecipes(recipeRows)
      setDashboard(dashboardData)
      setIngredients(ingredientRows)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load recipes and ingredients.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [token, refreshKey])

  const reportFilters = {
    report: reportType,
    range: reportRange,
    ...(reportRange === 'custom' ? { start: reportStart, end: reportEnd } : {}),
    ...(reportProduct ? { product: reportProduct } : {}),
    ...(reportCategory ? { category: reportCategory } : {}),
  }

  useEffect(() => {
    if (section !== 'usage') return
    let active = true
    setReportLoading(true)
    setReportError('')
    api.inventoryRecipeReport(token, reportFilters)
      .then((data) => {
        if (active) setReportData(data)
      })
      .catch((requestError) => {
        if (active) setReportError(requestError instanceof Error ? requestError.message : 'Could not load the recipe report.')
      })
      .finally(() => {
        if (active) setReportLoading(false)
      })
    return () => {
      active = false
    }
  }, [section, token, reportType, reportRange, reportStart, reportEnd, reportProduct, reportCategory])

  const filteredRecipes = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return recipes
    return recipes.filter((recipe) =>
      [recipe.name, recipe.product, recipe.code, recipe.category]
        .some((value) => value.toLowerCase().includes(query)),
    )
  }, [recipes, search])

  const filteredIngredients = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return ingredients
    return ingredients.filter((ingredient) =>
      [ingredient.name, ingredient.sku, ingredient.category, ingredient.supplier]
        .some((value) => value.toLowerCase().includes(query)),
    )
  }, [ingredients, search])

  const openNewRecipe = () => {
    setModalDraft(emptyDraft())
    setRecipeStep(0)
    setFormError('')
    setShowQuickIngredient(false)
  }

  const openEditRecipe = (recipe: InventoryRecipe) => {
    setModalDraft(recipeDraft(recipe))
    setRecipeStep(0)
    setFormError('')
    setShowQuickIngredient(false)
  }

  const openDuplicateRecipe = (recipe: InventoryRecipe) => {
    const draft = recipeDraft(recipe)
    setModalDraft({
      ...draft,
      id: undefined,
      duplicate_from: recipe.id,
      product: '',
      code: '',
      name: `${recipe.name} Copy`,
    })
    setRecipeStep(0)
    setFormError('')
    setShowQuickIngredient(false)
  }

  const updateRecipeField = <K extends keyof RecipeDraft>(key: K, value: RecipeDraft[K]) => {
    setModalDraft((current) => current ? { ...current, [key]: value } : current)
  }

  const updateIngredient = (
    index: number,
    key: keyof RecipeIngredientDraft,
    value: string,
  ) => {
    setModalDraft((current) => {
      if (!current) return current
      return {
        ...current,
        ingredients: current.ingredients.map((row, rowIndex) =>
          rowIndex === index
            ? {
                ...row,
                [key]: value,
                ...(key === 'item'
                  ? {
                      unit: ingredients.find((item) => String(item.id) === value)?.unit ?? '',
                    }
                  : {}),
              }
            : row,
        ),
      }
    })
  }

  const removeIngredient = (index: number) => {
    setModalDraft((current) => current
      ? { ...current, ingredients: current.ingredients.filter((_, rowIndex) => rowIndex !== index) }
      : current)
  }

  const saveRecipe = async (event: FormEvent) => {
    event.preventDefault()
    if (!modalDraft) return
    if (!modalDraft.product) {
      setFormError('Choose a sellable menu product.')
      setRecipeStep(0)
      return
    }
    if (!modalDraft.ingredients.length || modalDraft.ingredients.some((row) => !row.item || !row.quantity || !row.unit)) {
      setFormError('Choose an inventory ingredient and enter its quantity and unit.')
      setRecipeStep(1)
      return
    }
    setSaving(true)
    setFormError('')
    try {
      await api.saveInventoryRecipe(
        token,
        {
          ...modalDraft,
          product: Number(modalDraft.product),
          ingredients: modalDraft.ingredients.map((row) => ({
            ...row,
            item: Number(row.item),
          })),
        },
        modalDraft.id,
      )
      setModalDraft(null)
      await loadData()
      onRefresh()
      notify(modalDraft.id ? 'Recipe updated.' : 'Recipe saved.')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not save this recipe.')
    } finally {
      setSaving(false)
    }
  }

  const createIngredient = async () => {
    if (!quickIngredient.name.trim() || !quickIngredient.unit_of_measure.trim()) {
      setFormError('Enter an ingredient name and measurement unit.')
      return
    }
    const openingError = openingStockError()
    if (openingError) {
      setFormError(openingError)
      return
    }
    if (customIngredientCategory && !quickIngredient.category.trim()) {
      setFormError('Enter a category name.')
      return
    }
    setIngredientSaving(true)
    setFormError('')
    try {
      const saved = await api.createInventoryRecipeIngredient(token, {
        name: quickIngredient.name.trim(),
        category: quickIngredient.category.trim(),
        description: quickIngredient.description.trim(),
        item_type: 'stock',
        unit_of_measure: quickIngredient.unit_of_measure.trim(),
        reorder_level: quickIngredient.reorder_level || '0',
        maximum_stock: quickIngredient.maximum_stock || '0',
        reorder_quantity: quickIngredient.reorder_quantity || '0',
        opening_quantity: quickIngredient.opening_quantity,
        opening_unit_cost_ugx: quickIngredient.opening_unit_cost_ugx,
        is_active: true,
      })
      await loadData()
      updateRecipeField('ingredients', [
        ...(modalDraft?.ingredients ?? []),
        {
          item: String(saved.id),
          quantity: '',
          unit: saved.unit_of_measure,
          wastage_percent: '0',
          notes: '',
        },
      ])
      setQuickIngredient(emptyNewIngredient())
      setCustomIngredientCategory(false)
      setShowQuickIngredient(false)
      notify('Inventory ingredient created.')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not create the inventory item.')
    } finally {
      setIngredientSaving(false)
    }
  }

  const createStandaloneIngredient = async () => {
    if (!quickIngredient.name.trim() || !quickIngredient.unit_of_measure.trim()) {
      setStandaloneError('Enter an ingredient name and measurement unit.')
      return
    }
    if (!editingIngredientId) {
      const openingError = openingStockError()
      if (openingError) {
        setStandaloneError(openingError)
        return
      }
    }
    if (customIngredientCategory && !quickIngredient.category.trim()) {
      setStandaloneError('Enter a category name.')
      return
    }
    setIngredientSaving(true)
    setStandaloneError('')
    try {
      const itemInput = new FormData()
      itemInput.append('name', quickIngredient.name.trim())
      itemInput.append('category', quickIngredient.category.trim())
      itemInput.append('item_type', 'stock')
      itemInput.append('unit_of_measure', quickIngredient.unit_of_measure.trim())
      itemInput.append('reorder_level', quickIngredient.reorder_level || '0')
      itemInput.append('is_active', 'true')
      if (!editingIngredientId) {
        itemInput.append('description', quickIngredient.description.trim())
        itemInput.append('maximum_stock', quickIngredient.maximum_stock || '0')
        itemInput.append('reorder_quantity', quickIngredient.reorder_quantity || '0')
        itemInput.append('opening_quantity', quickIngredient.opening_quantity)
        itemInput.append('opening_unit_cost_ugx', quickIngredient.opening_unit_cost_ugx)
      }
      if (ingredientImageFile) {
        itemInput.append('image_file', ingredientImageFile)
      } else if (removeIngredientImage) {
        itemInput.append('remove_image', 'true')
      } else if (quickIngredient.image_url) {
        itemInput.append('image_url', quickIngredient.image_url)
      }
      if (editingIngredientId) {
        await api.savePurchasingItem(token, itemInput, editingIngredientId)
      } else {
        await api.createInventoryRecipeIngredient(token, itemInput)
      }
      const wasEditing = editingIngredientId !== null
      setEditingIngredientId(null)
      setShowStandaloneIngredient(false)
      setQuickIngredient(emptyNewIngredient())
      setCustomIngredientCategory(false)
      setIngredientImageFile(null)
      setRemoveIngredientImage(false)
      await loadData()
      onRefresh()
      notify(wasEditing ? 'Inventory ingredient updated.' : 'Inventory ingredient created.')
    } catch (requestError) {
      setStandaloneError(requestError instanceof Error ? requestError.message : 'Could not save the inventory item.')
    } finally {
      setIngredientSaving(false)
    }
  }

  const openRecipeDetail = async (recipe: InventoryRecipe) => {
    try {
      const detail = await api.inventoryRecipe(token, recipe.id)
      setSelectedRecipe(detail)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load recipe details.')
    }
  }

  const deactivateRecipe = async (recipe: InventoryRecipe) => {
    if (!window.confirm(
      `Remove the ${recipe.name} recipe from active use? Its version and order history will be retained.`,
    )) return
    try {
      await api.deleteInventoryRecipe(token, recipe.id)
      await loadData()
      onRefresh()
      notify('Recipe removed from active use. Its history was retained.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not deactivate the recipe.')
    }
  }

  const deleteIngredient = async () => {
    if (!selectedIngredient || !isSuperuser) return
    const ingredient = selectedIngredient
    setDeletingIngredientId(ingredient.id)
    setIngredientDeleteError('')
    try {
      await api.deletePurchasingItem(token, ingredient.id)
      setConfirmIngredientRemoval(false)
      setSelectedIngredient(null)
      setIngredientUsage(null)
      await loadData()
      onRefresh()
      notify(`"${ingredient.name}" was removed from active inventory. Its history was retained.`)
    } catch (requestError) {
      setIngredientDeleteError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not remove this ingredient from active inventory.',
      )
    } finally {
      setDeletingIngredientId(null)
    }
  }

  const openIngredientUsage = async (ingredient: InventoryRecipeIngredientRow) => {
    setSelectedIngredient(ingredient)
    setIngredientUsage(null)
    setUsageLoading(true)
    setIngredientDeleteError('')
    try {
      const usage = await api.inventoryRecipeIngredientUsage(token, ingredient.id)
      setIngredientUsage(usage)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load ingredient usage.')
    } finally {
      setUsageLoading(false)
    }
  }

  const exportReport = async (format: 'pdf' | 'xlsx') => {
    setExporting(format)
    try {
      const blob = await api.downloadInventoryRecipeReport(token, {
        ...reportFilters,
        export: format,
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `recipe-${reportType}-${today()}.${format}`
      link.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setReportError(requestError instanceof Error ? requestError.message : 'Could not export this report.')
    } finally {
      setExporting('')
    }
  }

  const selectedProduct = menuProducts.find(
    (product) => String(product.id) === modalDraft?.product,
  )
  const previewHasUnconvertedUnit = Boolean(modalDraft?.ingredients.some((row) => {
    const item = ingredients.find((ingredient) => String(ingredient.id) === row.item)
    return Boolean(item && row.unit && row.unit.toLowerCase() !== item.unit.toLowerCase())
  }))
  const previewCost = modalDraft && !previewHasUnconvertedUnit
    ? modalDraft.ingredients.reduce((total, row) => {
    const item = ingredients.find((ingredient) => String(ingredient.id) === row.item)
    if (!item || !row.quantity) return total
    const wastageFactor = (1 + Number(modalDraft.wastage_percent || 0) / 100)
      * (1 + Number(row.wastage_percent || 0) / 100)
    return total
      + (Number(row.quantity) / Math.max(0.001, Number(modalDraft.serving_size || 1)))
      * Number(item.unit_cost)
      * wastageFactor
    }, 0)
    : undefined
  const previewTotalCost = previewCost === undefined
    ? undefined
    : previewCost + Number(modalDraft?.other_cost_ugx || 0)
  const previewProfit = previewTotalCost === undefined || !selectedProduct
    ? undefined
    : selectedProduct.price_ugx - previewTotalCost
  const reportRows = reportData?.rows ?? []

  return (
    <section className="recipe-centre">
      <div className="recipe-centre-heading">
        <div>
          <span className="eyebrow">MENU PRODUCTION</span>
          <h2>Recipes & Ingredients</h2>
          <p>Manage menu recipes, ingredient availability, costs and consumption.</p>
        </div>
        <button type="button" className="button button-primary" onClick={openNewRecipe}>
          <Plus size={16} /> Add Recipe
        </button>
      </div>

      <div className="recipe-section-tabs" role="tablist" aria-label="Recipe workspace">
        {sections.map((entry) => (
          <button
            type="button"
            role="tab"
            key={entry.id}
            className={section === entry.id ? 'active' : ''}
            aria-selected={section === entry.id}
            onClick={() => setSection(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} retry={() => void loadData()} />}
      {loading ? <LoadingState label="Loading recipes and ingredient records…" /> : (
        <>
          {section === 'overview' && (
            <>
              {dashboard && (
                <div className="inventory-stat-grid recipe-stat-grid">
                  {[
                    { label: 'Total Recipes', value: dashboard.total_recipes, note: 'Recipe records', tone: 'recipes' },
                    { label: 'Configured Recipes', value: dashboard.configured_recipes, note: 'Linked to menu products', tone: 'configured' },
                    { label: 'Unconfigured Menu Products', value: dashboard.unconfigured_products, note: 'Need recipe setup', tone: 'unconfigured' },
                    { label: 'Total Ingredients', value: dashboard.total_ingredients, note: 'Tracked inventory items', tone: 'ingredients' },
                    { label: 'Recipes with Low Stock', value: dashboard.low_stock_recipes, note: 'Need stock attention', tone: 'low-stock' },
                    { label: 'Recipes with Updated Costs', value: dashboard.updated_costs, note: 'Updated costing records', tone: 'costs' },
                  ].map((stat) => (
                    <article className={`inventory-stat-card recipe-stat-card ${stat.tone}`} key={stat.label}>
                      <div className="recipe-stat-card-heading">
                        <span className="recipe-stat-indicator" />
                        <span>{stat.label}</span>
                      </div>
                      <strong>{formatNumber(stat.value)}</strong>
                      <small>{stat.note}</small>
                    </article>
                  ))}
                </div>
              )}
              <div className="recipe-overview-grid">
                <section className="panel recipe-panel">
                  <div className="recipe-overview-panel-heading">
                    <div>
                      <span className="eyebrow">RECIPE ACTIVITY</span>
                      <h3>Recently Updated Recipes</h3>
                    </div>
                    <span className="recipe-overview-count">{dashboard?.recently_updated.length ?? 0}</span>
                  </div>
                  {dashboard?.recently_updated.length ? (
                    <div className="recipe-overview-list">
                      {dashboard.recently_updated.map((recipe) => (
                        <button type="button" key={recipe.id} onClick={() => void openRecipeDetail(recipe)}>
                          <span className="recipe-overview-item-icon"><BookOpen size={16} /></span>
                          <span className="recipe-overview-item-copy">
                            <strong>{recipe.name}</strong>
                            <small>{recipe.product} · Updated {new Date(recipe.updated_at).toLocaleDateString()}</small>
                          </span>
                          <span className="recipe-overview-item-cost">{formatUGX(Number(recipe.total_cost_ugx))}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="recipe-overview-empty">
                      <span className="recipe-overview-empty-icon"><BookOpen size={20} /></span>
                      <div>
                        <strong>No recipes configured</strong>
                        <p>Create a recipe and link it to an existing menu product.</p>
                      </div>
                      <button type="button" className="button button-outline" onClick={openNewRecipe}>
                        <Plus size={14} /> Create recipe
                      </button>
                    </div>
                  )}
                </section>
                <section className="panel recipe-panel">
                  <div className="recipe-overview-panel-heading">
                    <div>
                      <span className="eyebrow">STOCK ALERTS</span>
                      <h3>Ingredients Requiring Replenishment</h3>
                    </div>
                    <span className="recipe-overview-count alert">
                      {dashboard?.replenishment_items.length ?? 0}
                    </span>
                  </div>
                  {dashboard?.replenishment_items.length ? (
                    <div className="recipe-overview-list recipe-replenishment-list">
                      {dashboard.replenishment_items.map((item) => (
                        <button type="button" key={item.id} onClick={() => setSection('ingredients')}>
                          <span className="recipe-replenishment-icon"><UtensilsCrossed size={15} /></span>
                          <span className="recipe-replenishment-copy">
                            <strong>{item.name}</strong>
                            <small>{item.sku ? `SKU ${item.sku}` : item.category || 'Inventory ingredient'}</small>
                            <span className="recipe-replenishment-progress" aria-hidden="true">
                              <span style={{
                                width: `${Number(item.minimum) > 0
                                  ? Math.min(100, Math.max(0, (Number(item.quantity) / Number(item.minimum)) * 100))
                                  : 0}%`,
                              }} />
                            </span>
                          </span>
                          <span className="recipe-replenishment-quantity">
                            <strong>{formatNumber(item.quantity)}</strong>
                            <small>of {formatNumber(item.minimum)} {item.unit}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="recipe-replenishment-empty">
                      <span className="recipe-replenishment-empty-icon"><UtensilsCrossed size={17} /></span>
                      <span><strong>No replenishment alerts</strong><small>Ingredients below their reorder levels will appear here.</small></span>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {(section === 'recipes' || section === 'costing') && (
            <>
              <div className="panel recipe-library-toolbar">
                <div className="recipe-library-toolbar-heading">
                  <div>
                    <span className="eyebrow">PRODUCTION CATALOG</span>
                    <h3>Recipe library</h3>
                    <p>Recipes, serving costs and ingredient availability.</p>
                  </div>
                  <span className="recipe-library-count"><strong>{filteredRecipes.length}</strong> {filteredRecipes.length === 1 ? 'recipe' : 'recipes'}</span>
                </div>
                <label className="recipe-search">
                  <Search size={16} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by recipe, menu product or code" />
                </label>
              </div>
              {filteredRecipes.length ? (
                <div className="recipe-card-grid">
                  {filteredRecipes.map((recipe) => {
                    const scale = Number(scaledServings[recipe.id] ?? recipe.serving_size)
                    return (
                      <article className="panel recipe-management-card" key={recipe.id}>
                        <div className="recipe-card-topline">
                          <span className={`recipe-availability ${recipe.availability}`}>
                            {recipe.availability === 'available' ? 'Available' : recipe.availability === 'limited' ? 'Limited ingredients' : 'Insufficient ingredients'}
                          </span>
                          <div className="recipe-card-actions">
                            <button type="button" aria-label="View recipe" onClick={() => void openRecipeDetail(recipe)}><BookOpen size={16} /></button>
                            <button type="button" aria-label="Edit recipe" onClick={() => openEditRecipe(recipe)}><span className="recipe-action-text">Edit</span></button>
                            <button type="button" aria-label="Duplicate recipe" onClick={() => openDuplicateRecipe(recipe)}><Copy size={15} /></button>
                            <button type="button" aria-label="Delete recipe" onClick={() => void deactivateRecipe(recipe)}><Trash2 size={15} /></button>
                          </div>
                        </div>
                        <div className="recipe-card-heading">
                          {recipe.product_image
                            ? <img src={recipe.product_image} alt="" />
                            : <span className="category-icon"><UtensilsCrossed size={18} /></span>}
                          <div>
                            <span className="recipe-card-product-label">MENU PRODUCT</span>
                            <h3>{recipe.name}</h3>
                            <p>{recipe.code || recipe.product} · {recipe.preparation_time_minutes} min</p>
                          </div>
                        </div>
                        <div className="recipe-cost-summary">
                          <div className="recipe-cost-primary"><span>Cost / serving</span><b>{formatUGX(Number(recipe.total_cost_ugx))}</b></div>
                          <div><span>Selling price</span><b>{formatUGX(Number(recipe.selling_price))}</b></div>
                          <div><span>Gross margin</span><b>{recipe.gross_margin_percent}%</b></div>
                        </div>
                        <div className="recipe-scale-control">
                          <label htmlFor={`scale-${recipe.id}`}>
                            <strong>Batch preview</strong>
                            <small>Scale ingredient amounts</small>
                          </label>
                          <input
                            id={`scale-${recipe.id}`}
                            type="number"
                            min="1"
                            step="1"
                            value={scaledServings[recipe.id] ?? recipe.serving_size}
                            onChange={(event) => setScaledServings((current) => ({ ...current, [recipe.id]: event.target.value }))}
                          />
                        </div>
                        <div className="recipe-card-ingredient-section">
                          <div className="recipe-card-section-heading">
                            <strong>Ingredients for batch</strong>
                            <span>{recipe.ingredients.length} {recipe.ingredients.length === 1 ? 'item' : 'items'}</span>
                          </div>
                          {recipe.ingredients.length ? (
                            <div className="recipe-ingredient-preview">
                              {recipe.ingredients.map((ingredient) => {
                                const quantity = Number(ingredient.quantity) / Number(recipe.serving_size || 1) * scale
                                return (
                                  <div key={ingredient.item_id}>
                                    <span>{ingredient.item}</span>
                                    <b>{Number.isFinite(quantity) ? quantity.toLocaleString(undefined, { maximumFractionDigits: 3 }) : '—'} {ingredient.unit}</b>
                                  </div>
                                )
                              })}
                            </div>
                          ) : (
                            <p className="recipe-card-no-ingredients">No ingredients have been added to this recipe.</p>
                          )}
                        </div>
                        <div className="recipe-card-footer">
                          <span>Last updated {new Date(recipe.updated_at).toLocaleDateString()}</span>
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <div className={`panel recipe-library-empty${search ? ' is-search-empty' : ''}`}>
                  <span className="recipe-library-empty-art">
                    <BookOpen size={25} />
                    {!search && <small>0 recipes</small>}
                  </span>
                  <div className="recipe-library-empty-copy">
                    <span className="eyebrow">{search ? 'SEARCH RESULTS' : 'PRODUCTION CATALOG'}</span>
                    <h3>{search ? 'No matching recipes' : 'No recipes configured'}</h3>
                    <p>
                      {search
                        ? 'We could not find a recipe, menu product or code matching your search.'
                        : 'Create your first recipe to connect a menu product with its ingredients, serving cost and availability.'}
                    </p>
                    {!search && <small>You can update ingredient quantities and costs at any time.</small>}
                  </div>
                  <div className="recipe-library-empty-action">
                    {search ? (
                      <button type="button" className="button button-outline" onClick={() => setSearch('')}>
                        <RotateCcw size={15} /> Clear search
                      </button>
                    ) : (
                      <button type="button" className="button button-primary" onClick={openNewRecipe}>
                        <Plus size={15} /> Create first recipe
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {section === 'ingredients' && (
            <>
              <div className="recipe-toolbar panel">
                <label className="recipe-search">
                  <Search size={16} />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ingredient, SKU, category or supplier" />
                </label>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => {
                    setQuickIngredient(emptyNewIngredient())
                    setCustomIngredientCategory(false)
                    setIngredientImageFile(null)
                    setRemoveIngredientImage(false)
                    setEditingIngredientId(null)
                    setStandaloneError('')
                    setSelectedIngredient(null)
                    setShowStandaloneIngredient(true)
                  }}
                >
                  <Plus size={15} /> Add Ingredient
                </button>
              </div>
              {filteredIngredients.length ? (
                <div className="panel recipe-table-panel">
                  <div className="recipe-ingredient-table-heading">
                    <div>
                      <span className="eyebrow">STOCK OVERVIEW</span>
                      <h3>Ingredient inventory</h3>
                      <p>Balances, costs and recipe usage at a glance.</p>
                    </div>
                    <span className="recipe-ingredient-count">
                      {filteredIngredients.length} {filteredIngredients.length === 1 ? 'ingredient' : 'ingredients'}
                    </span>
                  </div>
                  <div className="table-shell recipe-ingredient-table-shell">
                    <table className="recipe-ingredient-table">
                      <thead>
                        <tr>
                          <th>Ingredient</th>
                          <th>On hand</th>
                          <th>Unit cost</th>
                          <th>Stock value</th>
                          <th>Supplier</th>
                          <th>Recipes</th>
                          <th>Availability</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredIngredients.map((ingredient) => (
                          <tr key={ingredient.id} className="recipe-clickable-row" onClick={() => void openIngredientUsage(ingredient)}>
                            <td data-label="Ingredient" className="recipe-ingredient-identity">
                              <span className="recipe-ingredient-name">
                                {ingredient.image_url
                                  ? <img src={ingredient.image_url} alt="" />
                                  : <span className="recipe-ingredient-image-fallback"><UtensilsCrossed size={15} /></span>}
                              </span>
                              <span className="recipe-ingredient-description">
                                <strong>{ingredient.name}</strong>
                                <span className="recipe-ingredient-metadata">
                                  <span>{ingredient.sku ? `SKU ${ingredient.sku}` : 'SKU not set'}</span>
                                  <span className="recipe-ingredient-category">{ingredient.category || 'Uncategorised'}</span>
                                </span>
                              </span>
                            </td>
                            <td data-label="On hand" className="recipe-ingredient-on-hand">
                              <strong>{formatNumber(ingredient.quantity)} <small>{ingredient.unit}</small></strong>
                              <span>Minimum {formatNumber(ingredient.minimum)} {ingredient.unit}</span>
                            </td>
                            <td data-label="Unit cost">
                              <strong className="recipe-ingredient-money">{formatUGX(Number(ingredient.unit_cost))}</strong>
                            </td>
                            <td data-label="Stock value">
                              <strong className="recipe-ingredient-money recipe-ingredient-stock-value">{formatUGX(Number(ingredient.stock_value))}</strong>
                            </td>
                            <td data-label="Supplier" className="recipe-ingredient-supplier">{ingredient.supplier || 'No supplier linked'}</td>
                            <td data-label="Recipes">
                              <span className="recipe-ingredient-recipe-count">
                                <strong>{ingredient.used_in.length}</strong>
                                <span>{ingredient.used_in.length === 1 ? 'recipe' : 'recipes'}</span>
                              </span>
                            </td>
                            <td data-label="Availability">
                              <span className={`recipe-availability ${ingredient.status}`}>
                                {ingredient.status === 'in' ? 'In stock' : ingredient.status === 'low' ? 'Low stock' : 'Out of stock'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="panel"><EmptyState title="No inventory ingredients" description="Create an ingredient here or add stock items in Purchasing & Suppliers." /></div>
              )}
            </>
          )}

          {section === 'usage' && (
            <>
              <div className="recipe-report-filters panel">
                <div className="recipe-report-filter-heading">
                  <div>
                    <span className="eyebrow">REPORT BUILDER</span>
                    <strong>Choose a report and refine the results</strong>
                    <small>Filters are applied to ledger-backed recipe and order records.</small>
                  </div>
                  <div className="recipe-report-actions">
                    <button type="button" className="button button-outline" disabled={Boolean(exporting)} onClick={() => void exportReport('pdf')}>
                      <Download size={15} /> {exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}
                    </button>
                    <button type="button" className="button button-primary" disabled={Boolean(exporting)} onClick={() => void exportReport('xlsx')}>
                      <FileSpreadsheet size={15} /> {exporting === 'xlsx' ? 'Preparing…' : 'Export Excel'}
                    </button>
                  </div>
                </div>
                <FormField label="Report">
                  <select value={reportType} onChange={(event) => setReportType(event.target.value)}>
                    {reportOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                </FormField>
                <FormField label="Date range">
                  <select value={reportRange} onChange={(event) => setReportRange(event.target.value)}>
                    <option value="today">Today</option>
                    <option value="yesterday">Yesterday</option>
                    <option value="week">This week</option>
                    <option value="month">This month</option>
                    <option value="year">This year</option>
                    <option value="custom">Custom</option>
                  </select>
                </FormField>
                {reportRange === 'custom' && (
                  <>
                    <FormField label="Start date"><input type="date" value={reportStart} onChange={(event) => setReportStart(event.target.value)} /></FormField>
                    <FormField label="End date"><input type="date" value={reportEnd} onChange={(event) => setReportEnd(event.target.value)} /></FormField>
                  </>
                )}
                <FormField label="Menu product">
                  <select value={reportProduct} onChange={(event) => setReportProduct(event.target.value)}>
                    <option value="">All menu products</option>
                    {menuProducts.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                  </select>
                </FormField>
                <FormField label="Category">
                  <select value={reportCategory} onChange={(event) => setReportCategory(event.target.value)}>
                    <option value="">All categories</option>
                    {Array.from(new Map(menuProducts.map((product) => [product.category_id, product.category_name])).entries())
                      .map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </FormField>
              </div>
              {reportError && <ErrorState message={reportError} />}
              <section className="panel recipe-table-panel">
                <div className="recipe-report-heading">
                  <div className="recipe-report-title">
                    <span className="recipe-report-title-icon"><FileSpreadsheet size={18} /></span>
                    <div>
                      <span className="eyebrow">LEDGER-BASED REPORT</span>
                      <h3>{reportOptions.find((option) => option.id === reportType)?.label}</h3>
                    </div>
                  </div>
                  <div className="recipe-report-heading-meta">
                    {reportData && (
                      <span className="recipe-report-period">
                        <small>REPORTING PERIOD</small>
                        <strong>{reportData.start} – {reportData.end}</strong>
                      </span>
                    )}
                    <span className="recipe-report-row-count">
                      <strong>{reportData?.summary.rows ?? 0}</strong>
                      <small>{reportData?.summary.rows === 1 ? 'record' : 'records'}</small>
                    </span>
                  </div>
                </div>
                {reportLoading ? <LoadingState label="Loading recipe report…" /> : reportRows.length ? (
                  <div className="table-shell recipe-report-table-shell">
                    <table className="recipe-report-table">
                      <thead><tr>{reportData?.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
                      <tbody>
                        {reportRows.map((row, index) => (
                          <tr key={`${reportType}-${index}`}>
                            {Object.entries(row).map(([key, value]) => (
                              <td key={key}>{typeof value === 'string' && key.includes('cost')
                                ? formatUGX(Number(value))
                                : String(value ?? '—')}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="recipe-report-empty" role="status">
                    <span className="recipe-report-empty-icon"><FileSpreadsheet size={21} /></span>
                    <div>
                      <span className="eyebrow">NO MATCHING DATA</span>
                      <strong>No matching recipe records</strong>
                      <p>Try a wider date range or remove one of the filters.</p>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {modalDraft && (
        <Modal
          title={modalDraft.id ? 'Edit Recipe' : modalDraft.duplicate_from ? 'Duplicate Recipe' : 'Add Recipe'}
          subtitle={`Step ${recipeStep + 1} of 3 · ${recipeStep === 1 ? 'Ingredients & quantities' : recipeStep === 2 ? 'Review recipe' : 'Recipe details'}`}
          onClose={() => setModalDraft(null)}
          className="recipe-edit-modal"
        >
          <form onSubmit={saveRecipe} className="recipe-edit-form">
            {recipeStep === 0 && (
              <div className="recipe-form-grid">
                <FormField label="Menu product (required)">
                  <select
                    value={modalDraft.product}
                    onChange={(event) => {
                      const product = menuProducts.find((row) => String(row.id) === event.target.value)
                      setModalDraft((current) => current ? {
                        ...current,
                        product: event.target.value,
                        name: current.name || product?.name || '',
                      } : current)
                    }}
                    required
                  >
                    <option value="">Select an existing sellable product</option>
                    {menuProducts.map((product) => (
                      <option key={product.id} value={product.id} disabled={recipes.some((recipe) => recipe.product_id === product.id && recipe.id !== modalDraft.id)}>
                        {product.name} · {formatUGX(product.price_ugx)}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Recipe name">
                  <input value={modalDraft.name} onChange={(event) => updateRecipeField('name', event.target.value)} required maxLength={160} />
                </FormField>
                <FormField label="Recipe code">
                  <input value={modalDraft.code} onChange={(event) => updateRecipeField('code', event.target.value)} maxLength={48} />
                </FormField>
                <FormField label="Serving size">
                  <input type="number" min="0.001" step="0.001" value={modalDraft.serving_size} onChange={(event) => updateRecipeField('serving_size', event.target.value)} required />
                </FormField>
                <FormField label="Preparation time (minutes)">
                  <input type="number" min="0" step="1" value={modalDraft.preparation_time_minutes} onChange={(event) => updateRecipeField('preparation_time_minutes', event.target.value)} />
                </FormField>
                <FormField label="Description">
                  <textarea rows={3} value={modalDraft.description} onChange={(event) => updateRecipeField('description', event.target.value)} />
                </FormField>
                <label className="recipe-check-field">
                  <input type="checkbox" checked={modalDraft.auto_unavailable_when_insufficient} onChange={(event) => updateRecipeField('auto_unavailable_when_insufficient', event.target.checked)} />
                  Automatically mark this product unavailable when ingredients are insufficient
                </label>
              </div>
            )}

            {recipeStep === 1 && (
              <div className="recipe-ingredient-editor">
                <div className="recipe-ingredient-editor-heading">
                  <p>Add each ingredient and the quantity used for one full batch.</p>
                  <button type="button" className="button button-outline recipe-create-ingredient" onClick={() => setShowQuickIngredient((value) => !value)}>
                    <Plus size={15} /> Create Ingredient
                  </button>
                </div>
                <FormField label="Search ingredients">
                  <input value={ingredientSearch} onChange={(event) => setIngredientSearch(event.target.value)} placeholder="Name, SKU or category" />
                </FormField>
                {modalDraft.ingredients.map((ingredient, index) => {
                  const selectedItem = ingredients.find((row) => String(row.id) === ingredient.item)
                  return (
                    <div className="recipe-ingredient-editor-row" key={`ingredient-${index}`}>
                      <FormField label="Ingredient">
                        <select value={ingredient.item} onChange={(event) => updateIngredient(index, 'item', event.target.value)} required>
                          <option value="">Select ingredient</option>
                          {ingredients
                            .filter((row) => !ingredientSearch || `${row.name} ${row.sku} ${row.category}`.toLowerCase().includes(ingredientSearch.toLowerCase()))
                            .map((row) => (
                              <option key={row.id} value={row.id}>
                                {row.name} · {formatNumber(row.quantity)} {row.unit} · {formatUGX(Number(row.unit_cost))} / {row.unit}
                              </option>
                            ))}
                        </select>
                        {selectedItem && <small>{selectedItem.category || 'Uncategorised'} · {selectedItem.status === 'low' ? 'Low stock' : selectedItem.status === 'out' ? 'Out of stock' : 'Available'}</small>}
                      </FormField>
                      <FormField label="Quantity">
                        <input type="number" min="0.001" step="0.001" value={ingredient.quantity} onChange={(event) => updateIngredient(index, 'quantity', event.target.value)} required />
                      </FormField>
                      <FormField label="Unit">
                        <input value={ingredient.unit} onChange={(event) => updateIngredient(index, 'unit', event.target.value)} placeholder={selectedItem?.unit} required />
                      </FormField>
                      <FormField label="Wastage %">
                        <input type="number" min="0" max="100" step="0.01" value={ingredient.wastage_percent} onChange={(event) => updateIngredient(index, 'wastage_percent', event.target.value)} />
                      </FormField>
                      <FormField label="Notes">
                        <input value={ingredient.notes} onChange={(event) => updateIngredient(index, 'notes', event.target.value)} maxLength={240} />
                      </FormField>
                      <button type="button" className="button button-outline recipe-remove-ingredient" onClick={() => removeIngredient(index)} disabled={modalDraft.ingredients.length <= 1}>Remove</button>
                    </div>
                  )
                })}
                <button
                  type="button"
                  className="button button-outline recipe-add-row"
                  onClick={() => updateRecipeField('ingredients', [...modalDraft.ingredients, { item: '', quantity: '', unit: '', wastage_percent: '0', notes: '' }])}
                >
                  <Plus size={15} /> Add another ingredient
                </button>
                {showQuickIngredient && (
                  <div className="recipe-quick-ingredient">
                    <h4>New inventory ingredient</h4>
                    <div className="recipe-form-grid">
                      <FormField label="Name"><input value={quickIngredient.name} onChange={(event) => setQuickIngredient((current) => ({ ...current, name: event.target.value }))} /></FormField>
                      <div className="auto-sku-note">
                        <span>SKU</span>
                        <strong>Generated automatically</strong>
                        <small>A unique code will be assigned when saved.</small>
                      </div>
                      <FormField label="Category">
                        <select
                          value={customIngredientCategory ? '__custom__' : quickIngredient.category}
                          onChange={(event) => updateIngredientCategory(event.target.value)}
                        >
                          <option value="">No category</option>
                          {ingredientCategoryOptions.map((category) => (
                            <option key={category} value={category}>{category}</option>
                          ))}
                          <option value="__custom__">Add a custom category...</option>
                        </select>
                      </FormField>
                      {customIngredientCategory && (
                        <FormField label="New category name">
                          <input
                            required
                            maxLength={80}
                            value={quickIngredient.category}
                            onChange={(event) => setQuickIngredient((current) => ({ ...current, category: event.target.value }))}
                            placeholder="Type a new category"
                          />
                        </FormField>
                      )}
                      <FormField label="Stock measurement unit"><input value={quickIngredient.unit_of_measure} onChange={(event) => setQuickIngredient((current) => ({ ...current, unit_of_measure: event.target.value }))} /></FormField>
                      <FormField label="Minimum stock"><input type="number" min="0" step="0.001" value={quickIngredient.reorder_level} onChange={(event) => setQuickIngredient((current) => ({ ...current, reorder_level: event.target.value }))} /></FormField>
                      <FormField label="Opening quantity (required)">
                        <input type="number" min="0.001" step="0.001" value={quickIngredient.opening_quantity} onChange={(event) => setQuickIngredient((current) => ({ ...current, opening_quantity: event.target.value }))} />
                      </FormField>
                      <FormField label="Unit purchase cost (UGX, required)">
                        <input type="number" min="0" step="0.01" value={quickIngredient.opening_unit_cost_ugx} onChange={(event) => setQuickIngredient((current) => ({ ...current, opening_unit_cost_ugx: event.target.value }))} />
                      </FormField>
                      <small className="recipe-field-hint">Opening stock is added to Main Store. Unit cost is used to calculate inventory value.</small>
                      <FormField label="Maximum stock"><input type="number" min="0" step="0.001" value={quickIngredient.maximum_stock} onChange={(event) => setQuickIngredient((current) => ({ ...current, maximum_stock: event.target.value }))} /></FormField>
                      <FormField label="Reorder quantity"><input type="number" min="0" step="0.001" value={quickIngredient.reorder_quantity} onChange={(event) => setQuickIngredient((current) => ({ ...current, reorder_quantity: event.target.value }))} /></FormField>
                      <FormField label="Description"><textarea value={quickIngredient.description} onChange={(event) => setQuickIngredient((current) => ({ ...current, description: event.target.value }))} /></FormField>
                    </div>
                    <button type="button" className="button button-primary" disabled={ingredientSaving} onClick={() => void createIngredient()}>
                      {ingredientSaving ? 'Creating…' : 'Create and Add Ingredient'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {recipeStep === 2 && (
              <div className="recipe-review">
                <div className="recipe-review-grid">
                  <div><span>Menu product</span><b>{selectedProduct?.name || '—'}</b></div>
                  <div><span>Selling price</span><b>{formatUGX(selectedProduct?.price_ugx ?? 0)}</b></div>
                  <div><span>Ingredient cost / serving</span><b>{previewCost === undefined ? 'Check unit conversions' : formatUGX(previewCost)}</b></div>
                  <div><span>Preparation cost / serving</span><b>{formatUGX(Number(modalDraft.other_cost_ugx || 0))}</b></div>
                  <div><span>Total recipe cost / serving</span><b>{previewTotalCost === undefined ? '—' : formatUGX(previewTotalCost)}</b></div>
                  <div><span>Gross profit / serving</span><b>{previewProfit === undefined ? '—' : formatUGX(previewProfit)}</b></div>
                  <div><span>Gross margin</span><b>{previewProfit === undefined || !selectedProduct?.price_ugx ? '—' : `${formatNumber(previewProfit / selectedProduct.price_ugx * 100, 2)}%`}</b></div>
                </div>
                <FormField label="Additional preparation cost per serving (UGX)">
                  <input type="number" min="0" step="0.01" value={modalDraft.other_cost_ugx} onChange={(event) => updateRecipeField('other_cost_ugx', event.target.value)} />
                </FormField>
                <FormField label="Recipe-level preparation wastage (%)">
                  <input type="number" min="0" max="100" step="0.01" value={modalDraft.wastage_percent} onChange={(event) => updateRecipeField('wastage_percent', event.target.value)} />
                </FormField>
                <FormField label="Cooking instructions">
                  <textarea rows={5} value={modalDraft.preparation_instructions} onChange={(event) => updateRecipeField('preparation_instructions', event.target.value)} />
                </FormField>
                <p className="recipe-history-note">Saved recipe versions and inventory costs are preserved. Completed orders retain their posted movement costs.</p>
              </div>
            )}

            {formError && <p className="recipe-form-error" role="alert">{formError}</p>}
            <div className="recipe-modal-actions">
              <button type="button" className="button button-outline" onClick={() => recipeStep ? setRecipeStep((step) => step - 1) : setModalDraft(null)}>
                {recipeStep ? 'Previous' : 'Cancel'}
              </button>
              {recipeStep < 2 ? (
                <button type="button" className="button button-primary" onClick={() => {
                  setFormError('')
                  if (recipeStep === 0 && !modalDraft.product) {
                    setFormError('Choose a sellable menu product.')
                    return
                  }
                  if (recipeStep === 1 && modalDraft.ingredients.some((row) => !row.item || !row.quantity || !row.unit)) {
                    setFormError('Complete every ingredient row before continuing.')
                    return
                  }
                  setRecipeStep((step) => step + 1)
                }}>
                  Continue
                </button>
              ) : (
                <button type="submit" className="button button-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Recipe'}
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}

      {selectedRecipe && (
        <Modal title={selectedRecipe.name} subtitle={`${selectedRecipe.code || selectedRecipe.product} · ${selectedRecipe.availability}`} onClose={() => setSelectedRecipe(null)} className="recipe-detail-modal">
          <div className="recipe-detail-body">
            {selectedRecipe.product_image && <img className="recipe-detail-image" src={selectedRecipe.product_image} alt={selectedRecipe.product} />}
            <p>{selectedRecipe.description || 'No recipe description.'}</p>
            <div className="recipe-review-grid">
              <div><span>Selling price</span><b>{formatUGX(Number(selectedRecipe.selling_price))}</b></div>
              <div><span>Recipe cost</span><b>{formatUGX(Number(selectedRecipe.total_cost_ugx))}</b></div>
              <div><span>Gross profit</span><b>{formatUGX(Number(selectedRecipe.gross_profit_ugx))}</b></div>
              <div><span>Gross margin</span><b>{formatNumber(selectedRecipe.gross_margin_percent, 2)}%</b></div>
            </div>
            <h3>Ingredients</h3>
            <div className="table-shell"><table>
              <thead><tr><th>Ingredient</th><th>Quantity</th><th>Unit Cost</th><th>Cost / serving</th><th>Available</th><th>Status</th></tr></thead>
              <tbody>{selectedRecipe.ingredients.map((ingredient) => (
                <tr key={ingredient.item_id}>
                  <td>{ingredient.item}</td><td>{formatNumber(ingredient.quantity)} {ingredient.unit}</td>
                  <td>{formatUGX(Number(ingredient.unit_cost))}</td><td>{formatUGX(Number(ingredient.total_cost_ugx))}</td>
                  <td>{formatNumber(ingredient.available_stock ?? '0')} {ingredient.item_unit}</td><td>{ingredient.stock_status}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <h3>Cooking instructions</h3>
            <p className="recipe-instructions">{selectedRecipe.instructions || 'No instructions recorded.'}</p>
            <h3>Version history</h3>
            {selectedRecipe.versions?.length ? (
              <div className="recipe-version-list">
                {selectedRecipe.versions.map((version) => (
                  <div key={version.version}>
                    <b>Version {version.version}</b>
                    <span>{version.change_summary} · {new Date(version.created_at).toLocaleString()} · {version.created_by || 'System'}</span>
                  </div>
                ))}
              </div>
            ) : <p>No recipe version history available.</p>}
          </div>
        </Modal>
      )}

      {selectedIngredient && (
        <Modal title={selectedIngredient.name} subtitle={`${selectedIngredient.sku || 'Inventory ingredient'} · ${formatNumber(selectedIngredient.quantity)} ${selectedIngredient.unit} on hand`} onClose={() => { setSelectedIngredient(null); setIngredientUsage(null); setConfirmIngredientRemoval(false) }} className="recipe-detail-modal">
          {usageLoading ? <LoadingState label="Loading ingredient usage and purchase history…" /> : ingredientUsage ? (
            <div className="recipe-detail-body ingredient-detail-body">
              {ingredientDeleteError && (
                <div className="form-error" role="alert">{ingredientDeleteError}</div>
              )}
              <div className="recipe-detail-actions ingredient-detail-actions">
                <button
                  type="button"
                  className="button button-primary recipe-restock-button"
                  onClick={() => {
                    const itemId = selectedIngredient.id
                    setSelectedIngredient(null)
                    setIngredientUsage(null)
                    onStockIn(itemId)
                  }}
                >
                  <Plus size={15} /> Restock
                </button>
                <button type="button" className="button button-outline" onClick={() => {
                  setQuickIngredient({
                    name: selectedIngredient.name,
                    sku: selectedIngredient.sku,
                    category: selectedIngredient.category,
                    description: '',
                    unit_of_measure: selectedIngredient.unit,
                    reorder_level: selectedIngredient.minimum,
                    maximum_stock: '0',
                    reorder_quantity: '0',
                    opening_quantity: '',
                    opening_unit_cost_ugx: '',
                    image_url: selectedIngredient.image_url ?? '',
                  })
                  setCustomIngredientCategory(false)
                  setIngredientImageFile(null)
                  setRemoveIngredientImage(false)
                  setEditingIngredientId(selectedIngredient.id)
                  setSelectedIngredient(null)
                  setIngredientUsage(null)
                  setShowStandaloneIngredient(true)
                }}>Edit Ingredient Details</button>
                {isSuperuser && (
                  <button
                    type="button"
                    className="button button-outline button-danger"
                    disabled={deletingIngredientId === selectedIngredient.id}
                    onClick={() => setConfirmIngredientRemoval(true)}
                  >
                    <Trash2 size={15} />
                    {deletingIngredientId === selectedIngredient.id
                      ? 'Removing…'
                      : 'Remove ingredient'}
                  </button>
                )}
              </div>
              <div className="ingredient-detail-context">
                <div className="ingredient-detail-image">
                  {selectedIngredient.image_url
                    ? <img src={selectedIngredient.image_url} alt={selectedIngredient.name} />
                    : <UtensilsCrossed size={20} />}
                </div>
                <div className="ingredient-detail-context-copy">
                  <span>{selectedIngredient.category || 'Uncategorised ingredient'}</span>
                  <strong>{selectedIngredient.sku || 'No SKU assigned'}</strong>
                  <small>Reorder point: {formatNumber(selectedIngredient.minimum)} {selectedIngredient.unit}</small>
                </div>
                <span className={`recipe-availability ${selectedIngredient.status}`}>
                  {selectedIngredient.status === 'in' ? 'In stock' : selectedIngredient.status === 'low' ? 'Low stock' : 'Out of stock'}
                </span>
              </div>
              <div className="ingredient-detail-metrics">
                <div><span>Total consumed</span><strong>{formatNumber(ingredientUsage.total_quantity)} <small>{selectedIngredient.unit}</small></strong></div>
                <div><span>Consumption cost</span><strong>{formatUGX(Number(ingredientUsage.total_cost))}</strong></div>
                <div><span>Unit cost</span><strong>{formatUGX(Number(selectedIngredient.unit_cost))}</strong></div>
                <div><span>Stock value</span><strong>{formatUGX(Number(selectedIngredient.stock_value))}</strong></div>
              </div>
              <IngredientHistorySection
                eyebrow="RECIPE LINKS"
                title="Recipes using this ingredient"
                count={`${ingredientUsage.recipes.length} ${ingredientUsage.recipes.length === 1 ? 'recipe' : 'recipes'}`}
              >
                {ingredientUsage.recipes.length ? (
                  <div className="ingredient-recipe-list">
                    {ingredientUsage.recipes.map((recipe: any) => (
                      <div key={recipe.id}>
                        <span className="ingredient-recipe-icon"><BookOpen size={15} /></span>
                        <strong>{recipe.name}</strong>
                        <span>{formatNumber(recipe.quantity)} {recipe.unit}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ingredient-detail-empty">This ingredient is not currently linked to a recipe.</div>
                )}
              </IngredientHistorySection>
              <IngredientHistorySection
                eyebrow="CONSUMPTION"
                title="By menu product"
                count={`${ingredientUsage.consumption_by_product.length} ${ingredientUsage.consumption_by_product.length === 1 ? 'product' : 'products'}`}
              >
                {ingredientUsage.consumption_by_product.length ? (
                  <div className="table-shell ingredient-history-table-shell"><table className="ingredient-history-table">
                    <thead><tr><th>Product</th><th>Net quantity</th><th>Cost</th><th>Order movements</th></tr></thead>
                    <tbody>{ingredientUsage.consumption_by_product.map((row: any) => <tr key={row.product_id}>
                      <td>{row.product}</td><td>{formatNumber(row.quantity)} {selectedIngredient.unit}</td>
                      <td>{formatUGX(Number(row.cost))}</td><td>{row.transactions}</td>
                    </tr>)}</tbody>
                  </table></div>
                ) : <div className="ingredient-detail-empty">No order consumption by menu product has been recorded.</div>}
              </IngredientHistorySection>
              <IngredientHistorySection
                eyebrow="CONSUMPTION"
                title="By date"
                count={`${ingredientUsage.consumption_by_date.length} ${ingredientUsage.consumption_by_date.length === 1 ? 'day' : 'days'}`}
              >
                {ingredientUsage.consumption_by_date.length ? (
                  <div className="table-shell ingredient-history-table-shell"><table className="ingredient-history-table">
                    <thead><tr><th>Date</th><th>Quantity</th><th>Cost</th></tr></thead>
                    <tbody>{ingredientUsage.consumption_by_date.map((row: any) => <tr key={row.date}>
                      <td>{row.date}</td><td>{formatNumber(row.quantity)} {selectedIngredient.unit}</td><td>{formatUGX(Number(row.cost))}</td>
                    </tr>)}</tbody>
                  </table></div>
                ) : <div className="ingredient-detail-empty">No consumption has been recorded by date.</div>}
              </IngredientHistorySection>
              <IngredientHistorySection
                eyebrow="ORDER ACTIVITY"
                title="Consumption by order"
                count={`${ingredientUsage.movements.length} ${ingredientUsage.movements.length === 1 ? 'order' : 'orders'}`}
              >
                {ingredientUsage.movements.length ? (
                  <div className="table-shell ingredient-history-table-shell"><table className="ingredient-history-table">
                    <thead><tr><th>Date</th><th>Menu product</th><th>Order</th><th>Type</th><th>Quantity</th><th>Cost</th></tr></thead>
                    <tbody>{ingredientUsage.movements.map((movement: any) => <tr key={movement.movement}>
                      <td>{new Date(movement.date).toLocaleString()}</td><td>{movement.product || '—'}</td><td>{movement.order_id || '—'}</td>
                      <td><span className="ingredient-movement-type">{String(movement.movement_type || 'movement').replace(/_/g, ' ')}</span></td>
                      <td>{formatNumber(movement.quantity)} {movement.unit}</td><td>{formatUGX(Number(movement.total_cost))}</td>
                    </tr>)}</tbody>
                  </table></div>
                ) : <div className="ingredient-detail-empty">No order-linked consumption has been recorded.</div>}
              </IngredientHistorySection>
              <IngredientHistorySection
                eyebrow="PURCHASING"
                title="Purchase history"
                count={`${ingredientUsage.purchase_history.length} ${ingredientUsage.purchase_history.length === 1 ? 'receipt' : 'receipts'}`}
              >
                {ingredientUsage.purchase_history.length ? (
                  <div className="table-shell ingredient-history-table-shell"><table className="ingredient-history-table">
                    <thead><tr><th>Date</th><th>Supplier</th><th>Receipt</th><th>Quantity</th><th>Unit cost</th><th>Total</th></tr></thead>
                    <tbody>{ingredientUsage.purchase_history.map((movement: any) => <tr key={movement.movement}>
                      <td>{new Date(movement.date).toLocaleDateString()}</td><td>{movement.supplier || '—'}</td>
                      <td>{movement.transaction || movement.movement}</td><td>{formatNumber(movement.quantity)} {selectedIngredient.unit}</td>
                      <td>{formatUGX(Number(movement.unit_cost))}</td><td>{formatUGX(Number(movement.total_cost))}</td>
                    </tr>)}</tbody>
                  </table></div>
                ) : <div className="ingredient-detail-empty">No purchase receipts have been recorded for this ingredient.</div>}
              </IngredientHistorySection>
              <IngredientHistorySection
                eyebrow="INVENTORY LEDGER"
                title="Movement history"
                count={`${ingredientUsage.movement_history.length} ${ingredientUsage.movement_history.length === 1 ? 'movement' : 'movements'}`}
              >
                {ingredientUsage.movement_history.length ? (
                  <div className="table-shell ingredient-history-table-shell"><table className="ingredient-history-table">
                    <thead><tr><th>Date</th><th>Reference</th><th>Type</th><th>In</th><th>Out</th><th>Reason</th></tr></thead>
                    <tbody>{ingredientUsage.movement_history.map((movement: any) => <tr key={movement.movement}>
                      <td>{new Date(movement.date).toLocaleDateString()}</td><td>{movement.movement}</td>
                      <td><span className="ingredient-movement-type">{String(movement.movement_type || 'movement').replace(/_/g, ' ')}</span></td>
                      <td>{formatNumber(movement.quantity_in)} {selectedIngredient.unit}</td>
                      <td>{formatNumber(movement.quantity_out)} {selectedIngredient.unit}</td><td>{movement.reason || '—'}</td>
                    </tr>)}</tbody>
                  </table></div>
                ) : <div className="ingredient-detail-empty">No stock movements have been posted for this ingredient.</div>}
              </IngredientHistorySection>
            </div>
          ) : <EmptyState title="No usage history" description="Recipe consumption and purchase records appear as they are posted." />}
        </Modal>
      )}

      {selectedIngredient && confirmIngredientRemoval && (
        <Modal
          className="danger-modal"
          title={`Remove "${selectedIngredient.name}" from active inventory?`}
          subtitle="This cannot be undone from this screen. Review the effects before confirming."
          onClose={() => {
            if (deletingIngredientId !== selectedIngredient.id) {
              setConfirmIngredientRemoval(false)
              setIngredientDeleteError('')
            }
          }}
        >
          <div className="danger-confirmation-content">
            <div className="danger-confirmation-notice" role="alert">
              <AlertTriangle size={20} aria-hidden="true" />
              <div>
                <strong>Danger: ingredient will be deactivated</strong>
                <p>It will be removed from active inventory, not erased from the ledger.</p>
              </div>
            </div>
            <ul className="danger-confirmation-list">
              <li>
                Its current stock of {formatNumber(selectedIngredient.quantity)} {selectedIngredient.unit} remains recorded but is no longer active inventory.
              </li>
              <li>Purchase, order-consumption, and stock-movement history is retained.</li>
              <li>
                {ingredientUsage?.recipes?.length
                  ? `These active recipes remain unchanged and continue to reference the now-inactive ingredient: ${ingredientUsage.recipes.map((recipe: { name: string }) => recipe.name).join(', ')}.`
                  : 'There are no active recipe links to preserve.'}
              </li>
            </ul>
            {ingredientDeleteError && (
              <div className="form-error" role="alert">{ingredientDeleteError}</div>
            )}
            <div className="product-delete-actions">
              <button
                type="button"
                className="button button-outline"
                disabled={deletingIngredientId === selectedIngredient.id}
                onClick={() => {
                  setConfirmIngredientRemoval(false)
                  setIngredientDeleteError('')
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-danger"
                disabled={deletingIngredientId === selectedIngredient.id}
                onClick={() => void deleteIngredient()}
              >
                <Trash2 size={15} />
                {deletingIngredientId === selectedIngredient.id
                  ? 'Removing…'
                  : 'Remove from active inventory'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showStandaloneIngredient && (
        <Modal
          title={editingIngredientId ? 'Edit Inventory Ingredient' : 'Add Inventory Ingredient'}
          subtitle="The ingredient will use the existing inventory item and stock balance."
          onClose={() => setShowStandaloneIngredient(false)}
        >
          <div className="recipe-form-grid">
            <div className="form-field recipe-image-field">
              <span>Ingredient image</span>
              <div className="recipe-image-upload">
                <div className="recipe-image-preview">
                  {ingredientImagePreview ? (
                    <img src={ingredientImagePreview} alt="Selected ingredient preview" />
                  ) : quickIngredient.image_url && !removeIngredientImage ? (
                    <img src={quickIngredient.image_url} alt="Current ingredient" />
                  ) : (
                    <UtensilsCrossed size={20} />
                  )}
                </div>
                <div className="recipe-image-controls">
                  <label className="button button-outline recipe-image-choice">
                    Choose image
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(event: ChangeEvent<HTMLInputElement>) => {
                        const file = event.currentTarget.files?.[0] ?? null
                        setIngredientImageFile(file)
                        setRemoveIngredientImage(false)
                        event.currentTarget.value = ''
                      }}
                    />
                  </label>
                  {ingredientImageFile ? (
                    <button type="button" className="button button-outline" onClick={() => setIngredientImageFile(null)}>
                      Remove selection
                    </button>
                  ) : quickIngredient.image_url && !removeIngredientImage ? (
                    <button type="button" className="button button-outline" onClick={() => setRemoveIngredientImage(true)}>
                      Remove current image
                    </button>
                  ) : removeIngredientImage ? (
                    <button type="button" className="button button-outline" onClick={() => setRemoveIngredientImage(false)}>
                      Keep current image
                    </button>
                  ) : null}
                  <small>PNG, JPEG or WebP. Maximum 10 MB.</small>
                </div>
              </div>
            </div>
            <FormField label="Name (required)"><input value={quickIngredient.name} onChange={(event) => setQuickIngredient((current) => ({ ...current, name: event.target.value }))} required /></FormField>
            <div className="auto-sku-note">
              <span>SKU</span>
              <strong>{editingIngredientId ? quickIngredient.sku || 'No SKU assigned' : 'Generated automatically'}</strong>
              <small>{editingIngredientId ? 'Existing SKU is managed automatically.' : 'A unique code will be assigned when saved.'}</small>
            </div>
            <FormField label="Category">
              <select
                value={customIngredientCategory ? '__custom__' : quickIngredient.category}
                onChange={(event) => updateIngredientCategory(event.target.value)}
              >
                <option value="">No category</option>
                {ingredientCategoryOptions.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
                <option value="__custom__">Add a custom category...</option>
              </select>
            </FormField>
            {customIngredientCategory && (
              <FormField label="New category name">
                <input
                  required
                  maxLength={80}
                  value={quickIngredient.category}
                  onChange={(event) => setQuickIngredient((current) => ({ ...current, category: event.target.value }))}
                  placeholder="Type a new category"
                />
              </FormField>
            )}
            <FormField label="Unit (required)"><input value={quickIngredient.unit_of_measure} onChange={(event) => setQuickIngredient((current) => ({ ...current, unit_of_measure: event.target.value }))} required /></FormField>
            <FormField label="Minimum stock"><input type="number" min="0" step="0.001" value={quickIngredient.reorder_level} onChange={(event) => setQuickIngredient((current) => ({ ...current, reorder_level: event.target.value }))} /></FormField>
            {!editingIngredientId && (
              <>
                <FormField label="Opening quantity (required)">
                  <input type="number" min="0.001" step="0.001" value={quickIngredient.opening_quantity} onChange={(event) => setQuickIngredient((current) => ({ ...current, opening_quantity: event.target.value }))} required />
                </FormField>
                <FormField label="Unit purchase cost (UGX, required)">
                  <input type="number" min="0" step="0.01" value={quickIngredient.opening_unit_cost_ugx} onChange={(event) => setQuickIngredient((current) => ({ ...current, opening_unit_cost_ugx: event.target.value }))} required />
                </FormField>
                <small className="recipe-field-hint">Opening stock is added to Main Store. Unit cost is used to calculate inventory value.</small>
                <FormField label="Maximum stock"><input type="number" min="0" step="0.001" value={quickIngredient.maximum_stock} onChange={(event) => setQuickIngredient((current) => ({ ...current, maximum_stock: event.target.value }))} /></FormField>
                <FormField label="Reorder quantity"><input type="number" min="0" step="0.001" value={quickIngredient.reorder_quantity} onChange={(event) => setQuickIngredient((current) => ({ ...current, reorder_quantity: event.target.value }))} /></FormField>
                <FormField label="Description"><textarea value={quickIngredient.description} onChange={(event) => setQuickIngredient((current) => ({ ...current, description: event.target.value }))} /></FormField>
              </>
            )}
          </div>
          {standaloneError && <p className="recipe-form-error" role="alert">{standaloneError}</p>}
          <div className="recipe-modal-actions">
            <button type="button" className="button button-outline" onClick={() => setShowStandaloneIngredient(false)}>Cancel</button>
            <button type="button" className="button button-primary" disabled={ingredientSaving} onClick={() => void createStandaloneIngredient()}>
              {ingredientSaving ? 'Saving…' : editingIngredientId ? 'Save Ingredient' : 'Create Ingredient'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
