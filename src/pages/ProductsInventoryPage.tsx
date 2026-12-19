import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpFromLine,
  Boxes,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Download,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  PackageMinus,
  PackageX,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  TriangleAlert,
} from 'lucide-react'
import { api } from '../api'
import { CategoriesPage } from './CategoriesPage'
import { InventoryRecipesPanel } from './InventoryRecipesPanel'
import { LabelPrintingPanel } from './LabelPrintingPanel'
import { inventoryCategorySuggestions } from '../inventoryCategories'
import type { Category, Product } from '../types'
import type {
  InventoryReport,
  InventoryReportFilters,
  InventoryMovementDetail,
  InventoryMovementRow,
  InventoryReportRow,
  Supplier,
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
import { formatNumber, formatUGX } from '../utils'
import { optimizeImage } from '../image'
import './ProductsInventoryPage.css'

type InventoryTab =
  | 'overview'
  | 'categories'
  | 'stock'
  | 'recipes'
  | 'labels'
  | 'movements'
  | 'reports'

const tabs: Array<{ id: InventoryTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'categories', label: 'Product groups' },
  { id: 'stock', label: 'Stock Management' },
  { id: 'recipes', label: 'Recipes & Ingredients' },
  { id: 'labels', label: 'Barcode & QR Printing' },
  { id: 'movements', label: 'Stock Movements' },
  { id: 'reports', label: 'Stock Reports' },
]

const reportOptions = [
  { id: 'stock_valuation', label: 'Stock Valuation Report' },
  { id: 'stock_in', label: 'Stock In Report' },
  { id: 'stock_out', label: 'Stock Out Report' },
  { id: 'stock_loss', label: 'Stock Loss Report' },
  { id: 'low_stock', label: 'Low Stock Report' },
  { id: 'expiry', label: 'Expiry Report' },
  { id: 'stock_movements', label: 'Stock Movement Report' },
  { id: 'stocktaking_variance', label: 'Stock-Taking Variance Report' },
  { id: 'cogs', label: 'Cost of Goods Sold Report' },
  { id: 'ingredient_consumption', label: 'Ingredient Consumption Report' },
  { id: 'product_profitability', label: 'Product Profitability Report' },
]

const inventoryLocationSuggestions = [
  { name: 'Main Store', locationType: 'store' },
  { name: 'Kitchen', locationType: 'kitchen' },
  { name: 'Bar', locationType: 'department' },
]

const currentDate = () => {
  const date = new Date()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10)
}

const monthStart = () => `${currentDate().slice(0, 7)}-01`
const emptyMovementFilters = () => ({
  range: 'month',
  start: monthStart(),
  end: currentDate(),
  product: '',
  sku: '',
  category: '',
  movement_type: '',
  location: '',
  department: '',
  supplier: '',
  staff: '',
  transaction: '',
  q: '',
})

function displayReportValue(key: string, value: string | number | null) {
  if (value === null || value === '') return '—'
  if (
    ['value', 'unit_cost', 'revenue', 'cogs', 'gross_profit'].includes(key) ||
    key.includes('value_ugx')
  ) {
    return formatUGX(Number(value))
  }
  if (key === 'margin_percent') return `${value}%`
  if (key === 'date' || key === 'expiry_date') return String(value).slice(0, 10)
  return String(value)
}

export function ProductsInventoryPage({
  token,
  notify,
  isSuperuser,
  onNavigateToTransaction,
}: {
  token: string
  notify: (message: string) => void
  isSuperuser: boolean
  onNavigateToTransaction?: (
    page: 'orders' | 'purchases',
    reference: string,
    sourceType: string,
  ) => void
}) {
  const [activeTab, setActiveTab] = useState<InventoryTab>('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState<any>(null)
  const [stock, setStock] = useState<any[]>([])
  const [stockFilter, setStockFilter] = useState('all')
  const [stockCategory, setStockCategory] = useState('')
  const [stockLocation, setStockLocation] = useState('')
  const [selectedStockItem, setSelectedStockItem] = useState<any>(null)
  const [stockDetailLoading, setStockDetailLoading] = useState(false)
  const [quickRestockQuantity, setQuickRestockQuantity] = useState('')
  const [quickRestockUnitCost, setQuickRestockUnitCost] = useState('')
  const [quickRestockLocation, setQuickRestockLocation] = useState('')
  const [quickRestockError, setQuickRestockError] = useState('')
  const [stockItemModal, setStockItemModal] = useState(false)
  const [editingStockItem, setEditingStockItem] = useState<any | null>(null)
  const [stockCategoryCustomMode, setStockCategoryCustomMode] = useState(false)
  const [stockItemDraft, setStockItemDraft] = useState({
    name: '',
    sku: '',
    category: '',
    description: '',
    item_type: 'stock',
    unit: 'each',
    linked_menu_product: '',
    preferred_supplier: '',
    storage_location: '',
    minimum: '0',
    maximum: '0',
    reorder_quantity: '0',
    tracking_method: 'standard',
  })
  const [stockImagePreview, setStockImagePreview] = useState('')
  const [stockImageFile, setStockImageFile] = useState<File | null>(null)
  const [stockImageProcessing, setStockImageProcessing] = useState(false)
  const [stockImageError, setStockImageError] = useState('')
  const [stockImageDropActive, setStockImageDropActive] = useState(false)
  const stockImageInput = useRef<HTMLInputElement>(null)
  const stockImageRequestId = useRef(0)
  const stockImageObjectUrl = useRef('')
  const [locations, setLocations] = useState<any[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [locationFormOpen, setLocationFormOpen] = useState(false)
  const [locationNameDraft, setLocationNameDraft] = useState('')
  const [locationTypeDraft, setLocationTypeDraft] = useState('store')
  const [locationSaving, setLocationSaving] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [movements, setMovements] = useState<any>(null)
  const [movementLoading, setMovementLoading] = useState(false)
  const [movementError, setMovementError] = useState('')
  const [movementFilters, setMovementFilters] = useState(emptyMovementFilters)
  const [movementPage, setMovementPage] = useState(1)
  const [selectedMovement, setSelectedMovement] = useState<InventoryMovementRow | null>(null)
  const [movementDetail, setMovementDetail] = useState<InventoryMovementDetail | null>(null)
  const [movementDetailLoading, setMovementDetailLoading] = useState(false)
  const [movementExportBusy, setMovementExportBusy] = useState('')
  const [menuProducts, setMenuProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryProductFilter, setCategoryProductFilter] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [reportType, setReportType] = useState('stock_valuation')
  const [reportRange, setReportRange] = useState('month')
  const [reportStart, setReportStart] = useState(monthStart())
  const [reportEnd, setReportEnd] = useState(currentDate())
  const [reportCategory, setReportCategory] = useState('')
  const [reportProduct, setReportProduct] = useState('')
  const [reportLocation, setReportLocation] = useState('')
  const [reportSearch, setReportSearch] = useState('')
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')
  const [reportData, setReportData] = useState<InventoryReport | null>(null)
  const [reportFormatBusy, setReportFormatBusy] = useState('')
  const [selectedReportRow, setSelectedReportRow] = useState<InventoryReportRow | null>(null)
  const [reportTransactions, setReportTransactions] = useState<InventoryReportRow[]>([])
  const [transactionsLoading, setTransactionsLoading] = useState(false)
  const [dialog, setDialog] = useState<
    'in' | 'out' | 'adjustment' | 'loss' | 'transfer' | 'customer_return' | 'recipe' | null
  >(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [movementDraft, setMovementDraft] = useState({
    operation: 'in',
    item: '',
    location: '',
    quantity: '',
    actual_quantity: '',
    unit_cost: '',
    reason: '',
    department: '',
    idempotency_key: '',
    batch: '',
  })
  const [lossDraft, setLossDraft] = useState({
    item: '',
    location: '',
    quantity: '',
    reason: 'damaged',
    department: '',
    notes: '',
    idempotency_key: '',
    batch: '',
  })
  const [transferDraft, setTransferDraft] = useState({
    item: '',
    source_location: '',
    destination_location: '',
    quantity: '',
    notes: '',
    idempotency_key: '',
  })
  const [customerReturnDraft, setCustomerReturnDraft] = useState({
    item: '',
    location: '',
    quantity: '',
    source_reference: '',
    reason: '',
    idempotency_key: '',
  })

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      api.inventoryOverview(token),
      api.inventoryStock(token),
      api.inventoryLocations(token),
    ])
      .then(([overviewData, stockData, locationData]) => {
        if (!active) return
        setOverview(overviewData)
        setStock(stockData)
        setLocations(locationData)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load inventory.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token, refreshKey])

  useEffect(() => {
    const needsProducts = activeTab === 'recipes'
      || (activeTab === 'reports' && reportType === 'product_profitability')
      || stockItemModal
    const needsCategories = activeTab === 'reports'
    const needsSuppliers = stockItemModal
    if (!needsProducts && !needsCategories && !needsSuppliers) return

    let active = true
    Promise.all([
      needsProducts ? api.products(token) : Promise.resolve(null),
      needsCategories ? api.categories(token) : Promise.resolve(null),
      needsSuppliers ? api.purchasingSuppliers(token) : Promise.resolve(null),
    ])
      .then(([productRows, categoryRows, supplierRows]) => {
        if (!active) return
        if (productRows) setMenuProducts(productRows)
        if (categoryRows) setCategories(categoryRows)
        if (supplierRows) {
          const activeSuppliers = supplierRows.results.filter((supplier) => supplier.is_active)
          setSuppliers(activeSuppliers)
          setStockItemDraft((current) => ({
            ...current,
            preferred_supplier: activeSuppliers.some(
              (supplier) => String(supplier.id) === current.preferred_supplier,
            )
              ? current.preferred_supplier
              : '',
          }))
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load catalog data for inventory tools.',
          )
        }
      })
    return () => {
      active = false
    }
  }, [token, activeTab, reportType, stockItemModal, refreshKey])

  const movementQuery = {
    ...movementFilters,
    ...(movementFilters.range === 'custom'
      ? { start: movementFilters.start, end: movementFilters.end }
      : {}),
    page: movementPage,
    page_size: 20,
  }

  useEffect(() => {
    if (activeTab !== 'movements') return
    let active = true
    setMovementLoading(true)
    setMovementError('')
    api.inventoryMovements(token, movementQuery)
      .then((data) => {
        if (active) setMovements(data)
      })
      .catch((requestError) => {
        if (active) {
          setMovementError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load stock movements.',
          )
        }
      })
      .finally(() => {
        if (active) setMovementLoading(false)
      })
    return () => {
      active = false
    }
  }, [
    activeTab,
    token,
    movementPage,
    refreshKey,
    movementFilters,
  ])

  const reportFilters: InventoryReportFilters = {
    report: reportType,
    range: reportRange,
    ...(reportRange === 'custom' ? { start: reportStart, end: reportEnd } : {}),
    ...(reportCategory ? { category: reportCategory } : {}),
    ...(reportProduct ? { product: reportProduct } : {}),
    ...(reportLocation ? { location: reportLocation } : {}),
    ...(reportSearch.trim() ? { q: reportSearch.trim() } : {}),
  }

  useEffect(() => {
    if (activeTab !== 'reports') return
    let active = true
    setReportLoading(true)
    setReportError('')
    api.inventoryReport(token, reportFilters)
      .then((data) => {
        if (active) setReportData(data)
      })
      .catch((requestError) => {
        if (active) {
          setReportError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load this inventory report.',
          )
        }
      })
      .finally(() => {
        if (active) setReportLoading(false)
      })
    return () => {
      active = false
    }
  }, [
    activeTab,
    token,
    reportType,
    reportRange,
    reportStart,
    reportEnd,
    reportCategory,
    reportProduct,
    reportLocation,
    reportSearch,
  ])

  const openMovement = (
    operation: 'in' | 'out' | 'adjustment',
    itemId?: number,
    preferredLocationId?: number | null,
  ) => {
    setLocationFormOpen(false)
    setLocationNameDraft('')
    setLocationTypeDraft('store')
    setLocationError('')
    const stockItem = itemId
      ? stock.find((row) => row.id === itemId)
      : undefined
    setMovementDraft({
      operation,
      item: itemId ? String(itemId) : '',
      location: String(
        preferredLocationId
          ?? stockItem?.storage_location_id
          ?? locations[0]?.id
          ?? '',
      ),
      quantity: '',
      actual_quantity: '',
      unit_cost: '',
      reason: operation === 'adjustment'
        ? 'Physical stock correction'
        : operation === 'in' && itemId
          ? 'Stock restock'
          : '',
      department: '',
      idempotency_key: crypto.randomUUID(),
      batch: '',
    })
    setFormError('')
    setDialog(operation)
  }

  const createInventoryLocation = async () => {
    const name = locationNameDraft.trim()
    if (!name) {
      setLocationError('Enter a location name.')
      return
    }
    if (locations.some((location) => location.name.trim().toLowerCase() === name.toLowerCase())) {
      setLocationError('That location already exists. Select it from the list.')
      return
    }

    const codePrefix = name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 23) || 'LOCATION'
    const code = `${codePrefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`

    setLocationSaving(true)
    setLocationError('')
    try {
      const created = await api.createInventoryLocation(token, {
        name,
        code,
        location_type: locationTypeDraft,
      })
      setLocations((current) =>
        [...current, created].sort((left, right) => left.name.localeCompare(right.name)),
      )
      setMovementDraft((current) => ({
        ...current,
        location: String(created.id),
        batch: '',
      }))
      setLocationNameDraft('')
      setLocationTypeDraft('store')
      setLocationFormOpen(false)
      notify(`${created.name} added as an inventory location.`)
    } catch (requestError) {
      setLocationError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not add this inventory location.',
      )
    } finally {
      setLocationSaving(false)
    }
  }

  const openLoss = () => {
    setLossDraft({
      item: '',
      location: locations[0]?.id ? String(locations[0].id) : '',
      quantity: '',
      reason: 'damaged',
      department: '',
      notes: '',
      idempotency_key: crypto.randomUUID(),
      batch: '',
    })
    setFormError('')
    setDialog('loss')
  }

  const openTransfer = () => {
    setTransferDraft({
      item: '',
      source_location: locations[0]?.id ? String(locations[0].id) : '',
      destination_location: '',
      quantity: '',
      notes: '',
      idempotency_key: crypto.randomUUID(),
    })
    setFormError('')
    setDialog('transfer')
  }

  const openCustomerReturn = () => {
    setCustomerReturnDraft({
      item: '',
      location: locations[0]?.id ? String(locations[0].id) : '',
      quantity: '',
      source_reference: '',
      reason: '',
      idempotency_key: crypto.randomUUID(),
    })
    setFormError('')
    setDialog('customer_return')
  }

  const updateMovementFilter = (
    key: keyof ReturnType<typeof emptyMovementFilters>,
    value: string,
  ) => {
    setMovementFilters((current) => ({ ...current, [key]: value }))
    setMovementPage(1)
  }

  const submitMovement = async (event: FormEvent) => {
    event.preventDefault()
    if (!movementDraft.item || !movementDraft.location) {
      setFormError('Select an item and inventory location.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      await api.inventoryMovement(token, {
        ...movementDraft,
        item: Number(movementDraft.item),
        location: Number(movementDraft.location),
        quantity: movementDraft.quantity,
        actual_quantity: movementDraft.actual_quantity,
        unit_cost: movementDraft.unit_cost,
      })
      setDialog(null)
      setRefreshKey((value) => value + 1)
      notify(dialog === 'in' ? 'Stock received.' : dialog === 'out' ? 'Stock issued.' : 'Stock adjusted.')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not save inventory movement.')
    } finally {
      setSaving(false)
    }
  }

  const submitLoss = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      await api.inventoryLoss(token, {
        ...lossDraft,
        item: Number(lossDraft.item),
        location: Number(lossDraft.location),
      })
      setDialog(null)
      setRefreshKey((value) => value + 1)
      notify('Stock loss recorded.')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not record stock loss.')
    } finally {
      setSaving(false)
    }
  }

  const submitTransfer = async (event: FormEvent) => {
    event.preventDefault()
    if (!transferDraft.item || !transferDraft.source_location || !transferDraft.destination_location) {
      setFormError('Choose an item, source location, and destination location.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const result = await api.inventoryStockTransfer(token, {
        ...transferDraft,
        item: Number(transferDraft.item),
        source_location: Number(transferDraft.source_location),
        destination_location: Number(transferDraft.destination_location),
      })
      setDialog(null)
      setRefreshKey((value) => value + 1)
      notify(`Stock transfer ${result.reference} posted to both locations.`)
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not transfer stock.')
    } finally {
      setSaving(false)
    }
  }

  const submitCustomerReturn = async (event: FormEvent) => {
    event.preventDefault()
    if (!customerReturnDraft.item || !customerReturnDraft.location) {
      setFormError('Select an item and inventory location.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const result = await api.inventoryCustomerReturn(token, {
        ...customerReturnDraft,
        item: Number(customerReturnDraft.item),
        location: Number(customerReturnDraft.location),
        approved_for_resale: true,
      })
      setDialog(null)
      setRefreshKey((value) => value + 1)
      notify(`Approved customer return ${result.reference} received into stock.`)
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Could not record customer return.')
    } finally {
      setSaving(false)
    }
  }

  const openMovementDetails = async (row: InventoryMovementRow) => {
    setSelectedMovement(row)
    setMovementDetail(null)
    setMovementDetailLoading(true)
    try {
      setMovementDetail(
        await api.inventoryMovementDetail(token, row.reference) as InventoryMovementDetail,
      )
    } catch (requestError) {
      setMovementError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not load movement details.',
      )
    } finally {
      setMovementDetailLoading(false)
    }
  }

  const exportMovementLedger = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setMovementExportBusy(format)
    setMovementError('')
    try {
      const { range, start, end, ...rest } = movementFilters
      const filters = {
        ...rest,
        range,
        ...(range === 'custom' ? { start, end } : {}),
      }
      const blob = await api.downloadInventoryMovements(token, filters, format)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `inventory-movements-${range === 'custom' ? `${start}-${end}` : range}.${format}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      setMovementError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not export movement history.',
      )
    } finally {
      setMovementExportBusy('')
    }
  }

  const visibleStock = stock.filter((row) => {
    const matchesSearch = `${row.name} ${row.sku}`.toLowerCase().includes(search.toLowerCase())
    const matchesCategory = !stockCategory || String(row.category || '').toLowerCase() === stockCategory.toLowerCase()
    const matchesLocation = !stockLocation || (row.locations ?? []).some(
      (location: any) => String(location.location_id) === stockLocation,
    )
    const matchesFilter =
      stockFilter === 'all'
      || (stockFilter === 'ingredients' && /ingredient/i.test(String(row.category)))
      || (stockFilter === 'sellable' && row.linked_menu_product)
      || (stockFilter === 'operational' && /clean|laundry|toilet|packag|kitchen|guest|maintenance|operational/i.test(`${row.category} ${row.description}`))
      || (stockFilter === 'low' && row.status === 'low')
      || (stockFilter === 'out' && row.status === 'out')
      || (stockFilter === 'expiring' && (row.expiring_soon || row.expired))
    return matchesSearch && matchesCategory && matchesLocation && matchesFilter
  })
  const stockCategoryOptions = [
    ...inventoryCategorySuggestions,
    ...stock.map((row) => String(row.category || '').trim()).filter(Boolean),
  ].reduce<string[]>((options, category) => {
    if (!options.some((existing) => existing.toLowerCase() === category.toLowerCase())) {
      options.push(category)
    }
    return options
  }, [])

  const openStockDetails = async (row: any) => {
    setStockDetailLoading(true)
    setQuickRestockQuantity('')
    setQuickRestockUnitCost('')
    setQuickRestockLocation(String(row.storage_location_id ?? locations[0]?.id ?? ''))
    setQuickRestockError('')
    setSelectedStockItem(row)
    try {
      const details = await api.inventoryStockDetail(token, row.id)
      setSelectedStockItem(details)
      setQuickRestockLocation(String(details.storage_location_id ?? locations[0]?.id ?? ''))
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : 'Could not load stock item details.')
    } finally {
      setStockDetailLoading(false)
    }
  }

  const submitQuickRestock = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedStockItem || !quickRestockLocation) {
      setQuickRestockError('Select an inventory location before adding stock.')
      return
    }

    setSaving(true)
    setQuickRestockError('')
    try {
      await api.inventoryMovement(token, {
        operation: 'in',
        item: Number(selectedStockItem.id),
        location: Number(quickRestockLocation),
        quantity: quickRestockQuantity,
        actual_quantity: '',
        unit_cost: quickRestockUnitCost,
        reason: 'Stock restock',
        department: '',
        idempotency_key: crypto.randomUUID(),
        batch: '',
      })
      setSelectedStockItem(null)
      setQuickRestockQuantity('')
      setQuickRestockUnitCost('')
      setRefreshKey((value) => value + 1)
      notify('Stock received.')
    } catch (requestError) {
      setQuickRestockError(
        requestError instanceof Error ? requestError.message : 'Could not receive stock.',
      )
    } finally {
      setSaving(false)
    }
  }

  const clearStockImagePreview = () => {
    if (stockImageObjectUrl.current) {
      URL.revokeObjectURL(stockImageObjectUrl.current)
      stockImageObjectUrl.current = ''
    }
  }

  const chooseStockImage = async (file?: File) => {
    if (!file) return
    const requestId = ++stockImageRequestId.current
    setStockImageError('')
    setStockImageProcessing(true)
    try {
      const optimized = await optimizeImage(file, 'inventory-item-image')
      if (requestId === stockImageRequestId.current) {
        clearStockImagePreview()
        const preview = URL.createObjectURL(optimized)
        stockImageObjectUrl.current = preview
        setStockImagePreview(preview)
        setStockImageFile(optimized)
      }
    } catch (imageError) {
      if (requestId === stockImageRequestId.current) {
        setStockImageError(
          imageError instanceof Error ? imageError.message : 'Could not process this image.',
        )
      }
    } finally {
      if (requestId === stockImageRequestId.current) setStockImageProcessing(false)
    }
  }

  const dropStockImage = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setStockImageDropActive(false)
    void chooseStockImage(event.dataTransfer.files[0])
  }

  const resetStockImage = () => {
    stockImageRequestId.current += 1
    setStockImageProcessing(false)
    clearStockImagePreview()
    setStockImagePreview('')
    setStockImageFile(null)
    setStockImageError('')
  }

  const closeStockItemModal = () => {
    resetStockImage()
    setEditingStockItem(null)
    setStockItemModal(false)
  }

  const editStockItem = () => {
    if (!selectedStockItem) return
    resetStockImage()
    setStockCategoryCustomMode(false)
    setEditingStockItem(selectedStockItem)
    setStockItemDraft({
      name: selectedStockItem.name ?? '',
      sku: selectedStockItem.sku ?? '',
      category: selectedStockItem.category ?? '',
      description: selectedStockItem.description ?? '',
      item_type: selectedStockItem.item_type ?? 'stock',
      unit: selectedStockItem.unit ?? 'each',
      linked_menu_product: selectedStockItem.linked_menu_product
        ? String(selectedStockItem.linked_menu_product)
        : '',
      preferred_supplier: selectedStockItem.preferred_supplier_id
        ? String(selectedStockItem.preferred_supplier_id)
        : '',
      storage_location: selectedStockItem.storage_location_id
        ? String(selectedStockItem.storage_location_id)
        : '',
      minimum: String(selectedStockItem.minimum ?? '0'),
      maximum: String(selectedStockItem.maximum ?? '0'),
      reorder_quantity: String(selectedStockItem.reorder_quantity ?? '0'),
      tracking_method: selectedStockItem.tracking_method ?? 'standard',
    })
    setFormError('')
    setSelectedStockItem(null)
    setStockItemModal(true)
  }

  const submitStockItem = async (event: FormEvent) => {
    event.preventDefault()
    if (stockCategoryCustomMode && !stockItemDraft.category.trim()) {
      setFormError('Enter a category name.')
      return
    }
    if (!stockItemDraft.unit.trim()) {
      setFormError('Enter a unit of measurement.')
      return
    }
    if (stockImageProcessing) {
      setFormError('Wait for the image to finish optimizing before saving.')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const input = {
        name: stockItemDraft.name,
        category: stockItemDraft.category,
        description: stockItemDraft.description,
        unit: stockItemDraft.unit.trim(),
        linked_menu_product: stockItemDraft.linked_menu_product
          ? Number(stockItemDraft.linked_menu_product)
          : null,
        preferred_supplier: stockItemDraft.preferred_supplier
          ? Number(stockItemDraft.preferred_supplier)
          : null,
        storage_location: stockItemDraft.storage_location
          ? Number(stockItemDraft.storage_location)
          : null,
        minimum: stockItemDraft.minimum,
        maximum: stockItemDraft.maximum,
        reorder_quantity: stockItemDraft.reorder_quantity,
        tracking_method: stockItemDraft.tracking_method,
      }
      if (editingStockItem) {
        await api.updateInventoryStockItem(token, editingStockItem.id, input)
      } else {
        await api.createInventoryStockItem(token, {
          ...input,
          sku: stockItemDraft.sku,
          item_type: stockItemDraft.item_type,
        }, stockImageFile ?? undefined)
      }
      resetStockImage()
      setStockItemModal(false)
      setEditingStockItem(null)
      setRefreshKey((value) => value + 1)
      notify(editingStockItem ? 'Stock item updated.' : 'Stock item created.')
    } catch (requestError) {
      setFormError(
        requestError instanceof Error
          ? requestError.message
          : `Could not ${editingStockItem ? 'update' : 'create'} stock item.`,
      )
    } finally {
      setSaving(false)
    }
  }

  const exportStockManagement = async (format: 'csv' | 'xlsx' | 'pdf') => {
    try {
      const blob = await api.downloadInventoryStock(token, {
        ...(search ? { q: search } : {}),
        ...(stockCategory ? { category: stockCategory } : {}),
        ...(stockLocation ? { location: stockLocation } : {}),
        ...(stockFilter === 'low' ? { status: 'low' } : {}),
        ...(stockFilter === 'out' ? { status: 'out' } : {}),
        ...(stockFilter === 'expiring' ? { status: 'expiring' } : {}),
      }, format)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `stock-management.${format}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      notify(requestError instanceof Error ? requestError.message : 'Could not export stock management data.')
    }
  }
  const reportCategoryOptions = [
    ...categories.map((category) => ({
      value: String(category.id),
      label: category.name,
    })),
    ...Array.from(
      new Set(
        stock
          .map((row) => String(row.category || '').trim())
          .filter((name) => name && !categories.some(
            (category) => category.name.toLowerCase() === name.toLowerCase(),
          )),
      ),
    ).map((name) => ({ value: name, label: name })),
  ]
  const productFilterOptions = reportType === 'product_profitability'
    ? menuProducts.map((product) => ({ value: String(product.id), label: product.name }))
    : stock.map((item) => ({ value: String(item.id), label: item.name }))

  const openReportTransactions = async (row: InventoryReportRow) => {
    setSelectedReportRow(row)
    setReportTransactions([])
    setTransactionsLoading(true)
    try {
      const response = await api.inventoryReportTransactions(
        token,
        reportFilters,
        row,
      )
      setReportTransactions(Array.isArray(response) ? response : response.results)
    } catch (requestError) {
      setReportError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not load the transactions for this report row.',
      )
      setSelectedReportRow(null)
    } finally {
      setTransactionsLoading(false)
    }
  }

  const exportInventoryReport = async (format: 'pdf' | 'xlsx') => {
    setReportFormatBusy(format)
    setReportError('')
    try {
      const blob = await api.downloadInventoryReport(token, reportFilters, format)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `inventory-${reportType}-${reportData?.period.start ?? reportStart}-${reportData?.period.end ?? reportEnd}.${format}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      setReportError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not export this inventory report.',
      )
    } finally {
      setReportFormatBusy('')
    }
  }

  const reportSummaryCards = (() => {
    if (!reportData) return []
    const summary = reportData.summary
    const currency = (value: string | number) => formatUGX(Number(value || 0))
    switch (reportType) {
      case 'stock_valuation':
        return [
          ['Inventory value', currency(summary.value)],
          ['Tracked item/location rows', summary.rows],
          ['Units on hand', String(summary.quantity)],
        ]
      case 'stock_in':
        return [
          ['Receipt transactions', summary.rows],
          ['Quantity received', String(summary.quantity_in)],
          ['Received value', currency(summary.value)],
        ]
      case 'stock_out':
      case 'stock_loss':
      case 'stock_movements':
        return [
          ['Transactions', summary.rows],
          ['Quantity issued', String(summary.quantity_out)],
          ['Movement value', currency(summary.value)],
        ]
      case 'low_stock':
      case 'expiry':
        return [
          ['Items / batches', summary.rows],
          ['Quantity affected', String(summary.quantity)],
          ['Stock value', currency(summary.value)],
        ]
      case 'stocktaking_variance':
        return [
          ['Count variances', summary.rows],
          ['Net variance', String(summary.difference ?? summary.quantity)],
        ]
      case 'cogs':
        return [
          ['Ingredient groups', summary.rows],
          ['Consumed quantity', String(summary.quantity)],
          ['Cost of goods sold', currency(summary.value)],
        ]
      case 'ingredient_consumption':
        return [
          ['Ingredients consumed', summary.rows],
          ['Total quantity', String(summary.quantity)],
          ['Consumption cost', currency(summary.value)],
        ]
      case 'product_profitability':
        return [
          ['Products sold', summary.rows],
          ['Sales revenue', currency(summary.revenue)],
          ['Ledger COGS', currency(summary.cogs)],
          ['Gross profit', currency(summary.gross_profit)],
        ]
      default:
        return [['Report rows', summary.rows]]
    }
  })()

  const metric = (label: string, value: string | number) => (
    <article className="inventory-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
  const reportSummaryIcon = (label: string) => {
    const normalizedLabel = label.toLowerCase()
    if (/(value|cost|revenue|profit)/.test(normalizedLabel)) return <CircleDollarSign size={18} />
    if (/(quantity|units|variance)/.test(normalizedLabel)) return <Scale size={18} />
    return <Boxes size={18} />
  }
  const reportSummaryTone = (label: string) => {
    const normalizedLabel = label.toLowerCase()
    if (/(value|cost|revenue|profit)/.test(normalizedLabel)) return 'tone-value'
    if (/(quantity|units|variance)/.test(normalizedLabel)) return 'tone-received'
    return 'tone-products'
  }
  const reportSummaryNote = (label: string) => {
    const normalizedLabel = label.toLowerCase()
    if (/(value|cost|revenue|profit)/.test(normalizedLabel)) return 'Value for the selected report'
    if (/(quantity|units|variance)/.test(normalizedLabel)) return 'Quantity in matching results'
    return 'Matching results for these filters'
  }
  const chartMax = Math.max(
    1,
    ...(reportData?.chart.map((point) => Math.abs(Number(point.value))) ?? []),
  )

  return (
    <div className="inventory-page">
      <div className="inventory-header-stack">
        <PageHeading
          eyebrow="INVENTORY WORKSPACE"
          title="Products & Inventory"
          description="Manage products, ingredients, stock levels and inventory movements."
        />
        <div className="inventory-actions">
          <button className="button button-primary" onClick={() => openMovement('in')}>
            <ArrowDownToLine size={16} /> Stock In
          </button>
          <button className="button" onClick={() => openMovement('out')}>
            <ArrowUpFromLine size={16} /> Stock Out
          </button>
          <button className="button" onClick={() => openMovement('adjustment')}>
            <Scale size={16} /> Adjustment
          </button>
          <button className="button" onClick={openLoss}>
            <PackageMinus size={16} /> Stock Loss
          </button>
          <button className="button" onClick={openTransfer}>
            <ArrowRightLeft size={16} /> Transfer
          </button>
          <button className="button" onClick={openCustomerReturn}>
            <RotateCcw size={16} /> Customer Return
          </button>
        </div>
      </div>

      <div className="inventory-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className={activeTab === tab.id ? 'active' : ''}
            onClick={() => {
              setActiveTab(tab.id)
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} retry={() => setRefreshKey((value) => value + 1)} />}

      {activeTab === 'categories' && (
        <CategoriesPage
          token={token}
          notify={notify}
          isSuperuser={isSuperuser}
          selectedProductCategoryId={categoryProductFilter}
          onViewItems={setCategoryProductFilter}
          onClearCategoryFilter={() => setCategoryProductFilter(null)}
        />
      )}

      {activeTab === 'overview' && (
        loading ? <LoadingState label="Loading inventory overview…" /> : overview ? (
          <>
            <div className="inventory-overview-grid">
              {[
                {
                  label: 'Total Products',
                  value: overview.metrics.total_products,
                  note: 'Items tracked in inventory',
                  icon: <Boxes size={18} />,
                  tone: 'products',
                },
                {
                  label: 'Inventory Value',
                  value: formatUGX(Number(overview.metrics.inventory_value || 0)),
                  note: 'Current value at unit cost',
                  icon: <CircleDollarSign size={18} />,
                  tone: 'value',
                },
                {
                  label: 'Low Stock',
                  value: overview.metrics.low_stock,
                  note: 'Items at or below reorder level',
                  icon: <TriangleAlert size={18} />,
                  tone: 'low',
                },
                {
                  label: 'Out of Stock',
                  value: overview.metrics.out_of_stock,
                  note: 'Items with no available quantity',
                  icon: <PackageX size={18} />,
                  tone: 'out',
                },
                {
                  label: 'Stock Received',
                  value: String(overview.metrics.stock_received),
                  note: 'Quantity received',
                  icon: <ArrowDownToLine size={18} />,
                  tone: 'received',
                },
                {
                  label: 'Stock Issued',
                  value: String(overview.metrics.stock_issued),
                  note: 'Quantity issued',
                  icon: <ArrowUpFromLine size={18} />,
                  tone: 'issued',
                },
                {
                  label: 'Stock Losses',
                  value: formatUGX(Number(overview.stock_losses || 0)),
                  note: 'Recorded loss value',
                  icon: <PackageMinus size={18} />,
                  tone: 'loss',
                },
              ].map((item) => (
                <article key={item.label} className={`inventory-overview-stat tone-${item.tone}`}>
                  <div className="inventory-overview-stat-heading">
                    <span>{item.label}</span>
                    <i aria-hidden="true">{item.icon}</i>
                  </div>
                  <strong>{formatNumber(item.value)}</strong>
                  <small>{item.note}</small>
                </article>
              ))}
            </div>
            <div className="inventory-overview-panels">
              <section className="panel inventory-panel inventory-overview-panel">
                <div className="inventory-overview-panel-heading">
                  <div>
                    <span className="inventory-overview-eyebrow">NEEDS ATTENTION</span>
                    <h2>Low Stock Alerts</h2>
                  </div>
                  <span className="inventory-overview-count">{overview.low_stock_items.length} items</span>
                </div>
                {overview.low_stock_items.length ? (
                  <div className="inventory-overview-alert-list">
                    {overview.low_stock_items.map((row: any) => {
                      const quantity = Number(row.quantity) || 0
                      const reorderLevel = Number(row.reorder_level) || 0
                      const fill = reorderLevel > 0
                        ? Math.max(0, Math.min(100, quantity / reorderLevel * 100))
                        : 0
                      return (
                        <div key={row.id} className="inventory-overview-alert">
                          <span className="inventory-overview-alert-icon" aria-hidden="true">
                            <TriangleAlert size={16} />
                          </span>
                          <div className="inventory-overview-alert-info">
                            <strong>{row.name}</strong>
                            <small>{row.sku || 'No SKU'}</small>
                            <span
                              className="inventory-overview-stock-track"
                              role="img"
                              aria-label={`${formatNumber(row.quantity)} ${row.unit} in stock; reorder at ${formatNumber(row.reorder_level)}`}
                            >
                              <span style={{ width: `${fill}%` }} />
                            </span>
                          </div>
                          <div className="inventory-overview-alert-quantity">
                            <strong>{formatNumber(row.quantity)} {row.unit}</strong>
                            <small>Reorder at {formatNumber(row.reorder_level)}</small>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="inventory-overview-empty">
                    <span><PackageMinus size={19} /></span>
                    <strong>Stock levels look good</strong>
                    <small>All tracked items are above their reorder levels.</small>
                  </div>
                )}
              </section>
              <section className="panel inventory-panel inventory-overview-panel">
                <div className="inventory-overview-panel-heading">
                  <div>
                    <span className="inventory-overview-eyebrow">LATEST ACTIVITY</span>
                    <h2>Recent Stock Movements</h2>
                  </div>
                  <span className="inventory-overview-count">{overview.recent_movements.length} recent</span>
                </div>
                {overview.recent_movements.length ? (
                  <div className="inventory-overview-movement-list">
                    {overview.recent_movements.map((row: any) => {
                      const isStockIn = Number(row.quantity_in) > 0
                      return (
                        <div key={row.reference} className={`inventory-overview-movement ${isStockIn ? 'is-in' : 'is-out'}`}>
                          <span className="inventory-overview-movement-icon" aria-hidden="true">
                            {isStockIn ? <ArrowDownToLine size={16} /> : <ArrowUpFromLine size={16} />}
                          </span>
                          <div className="inventory-overview-movement-info">
                            <strong>{row.item}</strong>
                            <small>{row.reference}</small>
                            <span>{String(row.movement_type).replace(/_/g, ' ')}</span>
                          </div>
                          <strong className="inventory-overview-movement-quantity">
                            {isStockIn ? `+${formatNumber(row.quantity_in)}` : `-${formatNumber(row.quantity_out)}`}
                          </strong>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="inventory-overview-empty">
                    <span><ArrowRightLeft size={19} /></span>
                    <strong>No stock movements yet</strong>
                    <small>Receipts and issues will appear here.</small>
                  </div>
                )}
              </section>
            </div>
          </>
        ) : null
      )}

      {activeTab === 'stock' && (
        <>
          {overview && (
            <div className="inventory-stat-grid inventory-stock-summary">
              {metric('Total Stock Items', overview.metrics.total_products)}
              {metric('Inventory Value', formatUGX(Number(overview.metrics.inventory_value || 0)))}
              {metric('Low Stock Items', overview.metrics.low_stock)}
              {metric('Out of Stock Items', overview.metrics.out_of_stock)}
              {metric('Expiring Items', overview.metrics.expiring_items ?? 0)}
              {metric('Requiring Reorder', overview.metrics.requiring_reorder ?? 0)}
            </div>
          )}
          <div className="toolbar inventory-toolbar inventory-stock-toolbar">
            <form className="search-form" onSubmit={(event) => event.preventDefault()}>
              <Search size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search stock items" />
            </form>
            <select value={stockFilter} onChange={(event) => setStockFilter(event.target.value)}>
              <option value="all">All items</option>
              <option value="ingredients">Ingredients</option>
              <option value="sellable">Sellable stock</option>
              <option value="operational">Operational supplies</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
              <option value="expiring">Expiring soon</option>
            </select>
            <select value={stockCategory} onChange={(event) => setStockCategory(event.target.value)}>
              <option value="">All categories</option>
              {Array.from(new Set(stock.map((row) => String(row.category || '').trim()).filter(Boolean))).sort().map((category) =>
                <option key={category} value={category}>{category}</option>,
              )}
            </select>
            <select value={stockLocation} onChange={(event) => setStockLocation(event.target.value)}>
              <option value="">All locations</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
            <button type="button" className="button button-primary" onClick={() => {
              setEditingStockItem(null)
              setStockCategoryCustomMode(false)
              setStockItemDraft({
                name: '', sku: '', category: '', description: '', item_type: 'stock',
                unit: 'each', linked_menu_product: '', preferred_supplier: '', storage_location: '', minimum: '0',
                maximum: '0', reorder_quantity: '0', tracking_method: 'standard',
              })
              resetStockImage()
              setFormError('')
              setStockItemModal(true)
            }}>
              <Plus size={16} /> Add Stock Item
            </button>
            <button type="button" className="button button-outline" onClick={() => void exportStockManagement('xlsx')}>
              <FileSpreadsheet size={15} /> Export
            </button>
          </div>
          {loading ? <LoadingState label="Loading stock…" /> : visibleStock.length ? (
            <div className="table-shell inventory-stock-table-shell">
              <table className="inventory-stock-table">
                <thead><tr><th>Item</th><th>SKU</th><th>Category</th><th>Quantity</th><th>Minimum</th><th>Avg. cost</th><th>Value</th><th>Status</th></tr></thead>
                <tbody>
                  {visibleStock.map((row) => (
                    <tr
                      key={row.id}
                      className="inventory-stock-clickable-row"
                      tabIndex={0}
                      onClick={() => void openStockDetails(row)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          void openStockDetails(row)
                        }
                      }}
                    >
                      <td data-label="Item">
                        <span className="inventory-stock-item-name">
                          {row.image_url && <img src={row.image_url} alt="" loading="lazy" />}
                          <strong>{row.name}</strong>
                        </span>
                      </td>
                      <td data-label="SKU">{row.sku || '—'}</td>
                      <td data-label="Category">{row.category || '—'}</td>
                      <td data-label="Quantity">{formatNumber(row.quantity)} {row.unit}</td>
                      <td data-label="Minimum">{formatNumber(row.minimum)}</td>
                      <td data-label="Avg. cost">{formatUGX(Number(row.average_cost || 0))}</td>
                      <td data-label="Value">{formatUGX(Number(row.stock_value || 0))}</td>
                      <td data-label="Status">
                        <div className="inventory-stock-status-cell">
                          <span className={`availability ${row.status === 'in' ? 'available' : 'unavailable'}`}>{row.status === 'in' ? 'In stock' : row.status === 'low' ? 'Low stock' : 'Out of stock'}</span>
                          <button
                            type="button"
                            className="inventory-stock-add-button"
                            aria-label={`Add stock to ${row.name}`}
                            onClick={(event) => {
                              event.stopPropagation()
                              void openStockDetails(row)
                            }}
                          >
                            Add stock
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="panel"><EmptyState title="No stock items" description="Create purchasing items or receiving inventory to begin." /></div>}
        </>
      )}

      {activeTab === 'recipes' && (
        <InventoryRecipesPanel
          token={token}
          isSuperuser={isSuperuser}
          products={menuProducts}
          refreshKey={refreshKey}
          onRefresh={() => setRefreshKey((value) => value + 1)}
          onStockIn={(itemId) => openMovement('in', itemId)}
          notify={notify}
        />
      )}

      {activeTab === 'labels' && (
        <LabelPrintingPanel token={token} notify={notify} />
      )}

      {activeTab === 'movements' && (
        <section className="inventory-movement-centre">
          {movementError && <ErrorState message={movementError} retry={() => setRefreshKey((value) => value + 1)} />}
          <div className="inventory-overview-grid inventory-movement-summary">
            {[
              {
                label: 'Total Stock In',
                value: `${movements?.summary?.stock_in ?? '0.000'}`,
                note: 'Units received',
                icon: <ArrowDownToLine size={18} />,
                tone: 'tone-received',
              },
              {
                label: 'Total Stock Out',
                value: `${movements?.summary?.stock_out ?? '0.000'}`,
                note: 'Units issued',
                icon: <ArrowUpFromLine size={18} />,
                tone: 'tone-out',
              },
              {
                label: 'Total Adjustments',
                value: movements?.summary?.adjustments ?? 0,
                note: 'Balance corrections',
                icon: <Scale size={18} />,
                tone: 'tone-value',
              },
              {
                label: 'Total Stock Losses',
                value: movements?.summary?.losses ?? 0,
                note: 'Recorded loss entries',
                icon: <PackageMinus size={18} />,
                tone: 'tone-low',
              },
              {
                label: 'Movement Transactions',
                value: movements?.summary?.transactions ?? 0,
                note: 'Matching ledger entries',
                icon: <ArrowRightLeft size={18} />,
                tone: 'tone-products',
              },
            ].map((item) => (
              <article key={item.label} className={`inventory-overview-stat inventory-movement-summary-card ${item.tone}`}>
                <div className="inventory-overview-stat-heading">
                  <span>{item.label}</span>
                  <i aria-hidden="true">{item.icon}</i>
                </div>
                <strong>{formatNumber(item.value)}</strong>
                <small>{item.note}</small>
              </article>
            ))}
          </div>

          <div className="panel inventory-movement-filters">
            <div className="inventory-movement-filter-heading">
              <div>
                <span className="eyebrow">LEDGER FILTERS</span>
                <h3>Find a movement</h3>
                <p>Filter transactions by item, source, location or date, then export the results.</p>
              </div>
              <span className="inventory-movement-filter-count">{movements?.count ?? 0} matches</span>
            </div>
            <div className="inventory-movement-search">
              <FormField label="Search">
                <input
                  value={movementFilters.q}
                  onChange={(event) => updateMovementFilter('q', event.target.value)}
                  placeholder="Reference, product, SKU, reason…"
                />
              </FormField>
            </div>
            <FormField label="Date range">
              <select
                value={movementFilters.range}
                onChange={(event) => updateMovementFilter('range', event.target.value)}
              >
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="week">This week</option>
                <option value="month">This month</option>
                <option value="year">This year</option>
                <option value="custom">Custom date range</option>
              </select>
            </FormField>
            {movementFilters.range === 'custom' && (
              <>
                <FormField label="Start date">
                  <input
                    type="date"
                    value={movementFilters.start}
                    onChange={(event) => updateMovementFilter('start', event.target.value)}
                  />
                </FormField>
                <FormField label="End date">
                  <input
                    type="date"
                    value={movementFilters.end}
                    onChange={(event) => updateMovementFilter('end', event.target.value)}
                  />
                </FormField>
              </>
            )}
            <FormField label="Product">
              <select
                value={movementFilters.product}
                onChange={(event) => updateMovementFilter('product', event.target.value)}
              >
                <option value="">All products</option>
                {stock.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="SKU">
              <input
                value={movementFilters.sku}
                onChange={(event) => updateMovementFilter('sku', event.target.value)}
                placeholder="Filter by SKU"
              />
            </FormField>
            <FormField label="Category">
              <select
                value={movementFilters.category}
                onChange={(event) => updateMovementFilter('category', event.target.value)}
              >
                <option value="">All categories</option>
                {Array.from(new Set(stock.map((row) => String(row.category || '').trim()).filter(Boolean)))
                  .sort()
                  .map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </FormField>
            <FormField label="Movement type">
              <select
                value={movementFilters.movement_type}
                onChange={(event) => updateMovementFilter('movement_type', event.target.value)}
              >
                <option value="">All movement types</option>
                <option value="receipt">Supplier Purchase Received</option>
                <option value="opening">Opening Stock</option>
                <option value="customer_return">Customer Return</option>
                <option value="stock_increase">Approved Stock Increase</option>
                <option value="sales">Restaurant Sales Consumption</option>
                <option value="internal">Internal Usage</option>
                <option value="accommodation">Accommodation Consumption</option>
                <option value="purchase_return">Supplier Purchase Return</option>
                <option value="issue">Other Authorized Issues</option>
                <option value="adjustment">Stock Adjustment</option>
                <option value="positive_adjustment">Positive Adjustment</option>
                <option value="negative_adjustment">Negative Adjustment</option>
                <option value="physical_correction">Physical Stock Correction</option>
                <option value="correction">Correction</option>
                <option value="damaged">Damaged Stock</option>
                <option value="expired">Expired Stock</option>
                <option value="spoilage">Spoilage</option>
                <option value="theft">Theft</option>
                <option value="missing">Missing Stock</option>
                <option value="wastage">Preparation Wastage</option>
                <option value="transfer_out">Stock Transfer Out</option>
                <option value="transfer_in">Stock Transfer In</option>
                <option value="reversal">Reversal</option>
              </select>
            </FormField>
            <FormField label="Inventory location">
              <select
                value={movementFilters.location}
                onChange={(event) => updateMovementFilter('location', event.target.value)}
              >
                <option value="">All locations</option>
                {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </FormField>
            <FormField label="Department">
              <input
                value={movementFilters.department}
                onChange={(event) => updateMovementFilter('department', event.target.value)}
                placeholder="Filter department"
              />
            </FormField>
            <FormField label="Supplier">
              <input
                value={movementFilters.supplier}
                onChange={(event) => updateMovementFilter('supplier', event.target.value)}
                placeholder="Filter supplier"
              />
            </FormField>
            <FormField label="Staff member">
              <input
                value={movementFilters.staff}
                onChange={(event) => updateMovementFilter('staff', event.target.value)}
                placeholder="Name or username"
              />
            </FormField>
            <FormField label="Transaction reference">
              <input
                value={movementFilters.transaction}
                onChange={(event) => updateMovementFilter('transaction', event.target.value)}
                placeholder="Source transaction"
              />
            </FormField>
            <div className="inventory-movement-filter-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => {
                  setMovementFilters(emptyMovementFilters())
                  setMovementPage(1)
                }}
              >
                <RotateCcw size={15} /> Reset filters
              </button>
              <button
                type="button"
                className="button button-outline"
                disabled={Boolean(movementExportBusy)}
                onClick={() => void exportMovementLedger('pdf')}
              >
                <Download size={15} /> {movementExportBusy === 'pdf' ? 'Preparing…' : 'PDF'}
              </button>
              <button
                type="button"
                className="button button-outline"
                disabled={Boolean(movementExportBusy)}
                onClick={() => void exportMovementLedger('xlsx')}
              >
                <FileSpreadsheet size={15} /> {movementExportBusy === 'xlsx' ? 'Preparing…' : 'Excel'}
              </button>
              <button
                type="button"
                className="button button-outline"
                disabled={Boolean(movementExportBusy)}
                onClick={() => void exportMovementLedger('csv')}
              >
                <Download size={15} /> CSV
              </button>
            </div>
          </div>

          <div className="panel inventory-movement-table-panel">
            <div className="inventory-movement-table-heading">
              <div>
                <span className="eyebrow">INVENTORY AUDIT TRAIL</span>
                <h2>Stock movements ledger</h2>
                <p>Select any row to inspect its full movement details.</p>
              </div>
              <div className="inventory-movement-table-meta">
                <strong>{movements?.count ?? 0} transactions</strong>
                <span>{movements?.period?.start ?? '—'} — {movements?.period?.end ?? '—'}</span>
              </div>
            </div>
            {movementLoading ? <LoadingState label="Loading stock movement ledger…" /> : (
              movements?.results?.length ? (
                <div className="table-shell inventory-movement-table-shell">
                  <table>
                    <thead>
                      <tr>
                        <th>Movement Reference</th><th>Date and Time</th><th>Product Name</th>
                        <th>SKU</th><th>Category</th><th>Movement Type</th>
                        <th>Quantity In</th><th>Quantity Out</th><th>Previous Balance</th>
                        <th>New Balance</th><th>Unit Cost</th><th>Total Value</th>
                        <th>Related Transaction</th><th>Performed By</th><th>Status</th><th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.results.map((row: InventoryMovementRow) => {
                        const tone = row.movement_type.startsWith('transfer_')
                          ? 'transfer'
                          : ['adjustment', 'positive_adjustment', 'negative_adjustment', 'physical_correction', 'correction'].includes(row.movement_type)
                            ? 'adjustment'
                            : row.quantity_in !== '0.000'
                              ? 'in'
                              : 'out'
                        return (
                          <tr
                            key={row.reference}
                            className="inventory-movement-clickable-row"
                            onClick={() => void openMovementDetails(row)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                void openMovementDetails(row)
                              }
                            }}
                            tabIndex={0}
                          >
                            <td><strong>{row.reference}</strong></td>
                            <td>{new Date(row.created_at).toLocaleString()}</td>
                            <td><strong>{row.item}</strong></td>
                            <td>{row.sku || '—'}</td>
                            <td>{row.category || '—'}</td>
                            <td><span className={`movement-type-pill ${tone}`}>{row.movement_label}</span></td>
                            <td className="movement-quantity-in">{formatNumber(row.quantity_in)}</td>
                            <td className="movement-quantity-out">{formatNumber(row.quantity_out)}</td>
                            <td>{formatNumber(row.previous_balance)}</td>
                            <td><strong>{formatNumber(row.new_balance)}</strong></td>
                            <td>{formatUGX(Number(row.unit_cost))}</td>
                            <td>{formatUGX(Number(row.total_value))}</td>
                            <td>{row.related_transaction || '—'}</td>
                            <td>{row.created_by}</td>
                            <td><span className="movement-status-pill">{row.status}</span></td>
                            <td>
                              <button
                                type="button"
                                className="button button-outline button-small"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void openMovementDetails(row)
                                }}
                              >
                                Details
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="No stock movements yet."
                  description="Your inventory transactions will automatically appear here when stock is received, issued, adjusted, transferred or consumed."
                />
              )
            )}
            {Number(movements?.count ?? 0) > 20 && (
              <div className="inventory-movement-pagination">
                <button
                  type="button"
                  className="button button-outline"
                  disabled={movementPage <= 1 || movementLoading}
                  onClick={() => setMovementPage((page) => page - 1)}
                >
                  <ChevronLeft size={15} /> Previous
                </button>
                <span>Page {movementPage} of {Math.max(1, Math.ceil(Number(movements?.count ?? 0) / 20))}</span>
                <button
                  type="button"
                  className="button button-outline"
                  disabled={movementPage >= Math.ceil(Number(movements?.count ?? 0) / 20) || movementLoading}
                  onClick={() => setMovementPage((page) => page + 1)}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {activeTab === 'reports' && (
        <section className="inventory-report-centre">
          <div className="inventory-report-toolbar panel">
            <div className="inventory-report-toolbar-heading">
              <div>
                <span className="eyebrow">REPORT BUILDER</span>
                <h3>Choose what to review</h3>
                <p>Adjust the report and filters, then export or inspect the matching records.</p>
              </div>
            </div>
            <FormField label="Report">
              <select value={reportType} onChange={(event) => {
                setReportType(event.target.value)
                setReportProduct('')
              }}>
                {reportOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Date range">
              <select value={reportRange} onChange={(event) => setReportRange(event.target.value)}>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="week">This week</option>
                <option value="month">This month</option>
                <option value="year">This year</option>
                <option value="custom">Custom range</option>
              </select>
            </FormField>
            <FormField label="Category">
              <select value={reportCategory} onChange={(event) => setReportCategory(event.target.value)}>
                <option value="">All categories</option>
                {reportCategoryOptions.map((category) => (
                  <option key={`${category.value}-${category.label}`} value={category.value}>
                    {category.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={reportType === 'product_profitability' ? 'Menu product' : 'Inventory item'}>
              <select value={reportProduct} onChange={(event) => setReportProduct(event.target.value)}>
                <option value="">All products</option>
                {productFilterOptions.map((product) => (
                  <option key={product.value} value={product.value}>{product.label}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Inventory location">
              <select value={reportLocation} onChange={(event) => setReportLocation(event.target.value)}>
                <option value="">All locations</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>{location.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Search">
              <input
                type="search"
                value={reportSearch}
                onChange={(event) => setReportSearch(event.target.value)}
                placeholder="Search products or references"
              />
            </FormField>
            {reportRange === 'custom' && (
              <>
                <FormField label="From">
                  <input type="date" value={reportStart} max={reportEnd} onChange={(event) => setReportStart(event.target.value)} />
                </FormField>
                <FormField label="To">
                  <input type="date" value={reportEnd} min={reportStart} onChange={(event) => setReportEnd(event.target.value)} />
                </FormField>
              </>
            )}
            <div className="inventory-report-export">
              <button
                type="button"
                className="button button-outline"
                disabled={Boolean(reportFormatBusy) || reportLoading}
                onClick={() => void exportInventoryReport('pdf')}
              >
                <Download size={15} />
                {reportFormatBusy === 'pdf' ? 'Preparing…' : 'PDF'}
              </button>
              <button
                type="button"
                className="button button-outline"
                disabled={Boolean(reportFormatBusy) || reportLoading}
                onClick={() => void exportInventoryReport('xlsx')}
              >
                <FileSpreadsheet size={15} />
                {reportFormatBusy === 'xlsx' ? 'Preparing…' : 'Excel'}
              </button>
            </div>
          </div>

          {reportError && <div className="form-error" role="alert">{reportError}</div>}
          {reportLoading ? (
            <LoadingState label="Calculating report from inventory transactions…" />
          ) : reportData ? (
            <>
              <div className="inventory-report-heading">
                <div className="inventory-report-heading-main">
                  <span className="eyebrow">INVENTORY REPORTING CENTRE</span>
                  <h2>{reportData.title}</h2>
                  <p>Ledger-based results for the selected reporting period.</p>
                  {reportData.notes && <small className="inventory-report-note">{reportData.notes}</small>}
                </div>
                <div className="inventory-report-period">
                  <span>REPORTING PERIOD</span>
                  <strong>{reportData.period.start} — {reportData.period.end}</strong>
                  <small>{reportData.summary.rows} detail rows</small>
                </div>
              </div>
              <div className="inventory-stat-grid inventory-report-stat-grid">
                {reportSummaryCards.map(([label, value]) => (
                  <article
                    key={String(label)}
                    className={`inventory-overview-stat inventory-report-summary-card ${reportSummaryTone(String(label))}`}
                  >
                    <div className="inventory-overview-stat-heading">
                      <span>{label}</span>
                      <i aria-hidden="true">{reportSummaryIcon(String(label))}</i>
                    </div>
                    <strong>{value}</strong>
                    <small>{reportSummaryNote(String(label))}</small>
                  </article>
                ))}
              </div>

              <div className="panel inventory-report-chart">
                <div className="inventory-report-section-heading">
                  <div><span className="eyebrow">BREAKDOWN</span><h3>Report summary</h3></div>
                  <span>Top 10 · {reportData.title}</span>
                </div>
                {reportData.chart.length ? (
                  <div className="inventory-chart-bars">
                    {reportData.chart.map((point, index) => {
                      const numericValue = Number(point.value)
                      const width = Math.max(2, Math.abs(numericValue) / chartMax * 100)
                      return (
                        <div className="inventory-chart-row" key={`${point.label}-${index}`}>
                          <span title={point.label}>{point.label}</span>
                          <div className="inventory-chart-track">
                            <div className="inventory-chart-fill" style={{ width: `${width}%` }} />
                          </div>
                          <b>{Number.isFinite(numericValue) ? numericValue.toLocaleString('en-UG', { maximumFractionDigits: 2 }) : '0'}</b>
                        </div>
                      )
                    })}
                  </div>
                ) : <EmptyState title="No data for this period" description="Try a different date range or filters." />}
              </div>

              <div className="panel inventory-report-table-panel">
                <div className="inventory-report-section-heading">
                  <div><span className="eyebrow">DETAIL</span><h3>{reportData.title}</h3></div>
                  <span>Click any row to inspect source transactions</span>
                </div>
                {reportData.rows.length ? (
                  <div className="table-shell inventory-report-table-shell">
                    <table>
                      <thead>
                        <tr>
                          {reportData.columns.map((column) => <th key={column.key}>{column.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.rows.map((row, index) => (
                          <tr
                            key={`${String(row.transaction_id ?? row.item_id ?? row.product_id ?? index)}-${String(row.location_id ?? index)}`}
                            className="inventory-report-clickable-row"
                            tabIndex={0}
                            aria-label={`View transactions for ${String(row.item ?? row.product ?? row.reference ?? 'report row')}`}
                            onClick={() => void openReportTransactions(row)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                void openReportTransactions(row)
                              }
                            }}
                          >
                            {reportData.columns.map((column) => (
                              <td key={column.key}>
                                {displayReportValue(column.key, row[column.key] ?? null)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState title="No report rows" description="No matching inventory transactions were found for this period." />
                )}
              </div>
            </>
          ) : null}
        </section>
      )}

      {stockItemModal && (
        <Modal
          title={editingStockItem ? 'Edit stock item' : 'Add stock item'}
          subtitle={editingStockItem
            ? 'Update its name, unit, and stock settings. Stock quantities are recorded as movements.'
            : 'Create one authoritative inventory item and link it to a menu product only when appropriate.'}
          onClose={closeStockItemModal}
        >
          <form className="editor-form" onSubmit={submitStockItem}>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            {!editingStockItem && <div className="form-field product-image-field">
              <span>Stock item image</span>
              <div
                className={`image-upload${stockImageDropActive ? ' is-dragging' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setStockImageDropActive(true)
                }}
                onDragLeave={() => setStockImageDropActive(false)}
                onDrop={dropStockImage}
              >
                <input
                  ref={stockImageInput}
                  className="image-upload-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Upload stock item image"
                  onChange={(event) => {
                    void chooseStockImage(event.currentTarget.files?.[0])
                    event.currentTarget.value = ''
                  }}
                />
                {stockImagePreview ? (
                  <div className="image-upload-preview">
                    <img src={stockImagePreview} alt={`${stockItemDraft.name || 'Stock item'} preview`} />
                    <div className="image-upload-copy">
                      <strong>{stockImageProcessing ? 'Optimizing image…' : 'Image ready to upload'}</strong>
                      <span>Choose a replacement or remove the image.</span>
                      <div className="image-upload-actions">
                        <button
                          type="button"
                          className="button button-outline"
                          disabled={stockImageProcessing}
                          onClick={() => stockImageInput.current?.click()}
                        >
                          <ImagePlus size={15} /> Replace image
                        </button>
                        <button type="button" className="button button-outline" onClick={resetStockImage}>
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="image-upload-empty">
                    <ImagePlus size={24} />
                    <strong>{stockImageProcessing ? 'Optimizing image…' : 'Drop an image here'}</strong>
                    <span>or choose a file from your device</span>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => stockImageInput.current?.click()}
                      disabled={stockImageProcessing}
                    >
                      Browse images
                    </button>
                    <small>JPG, PNG, or WebP · optimized before upload</small>
                  </div>
                )}
              </div>
              {stockImageError && <span className="form-error" role="alert">{stockImageError}</span>}
            </div>}
            <FormField label="Item name">
              <input required value={stockItemDraft.name} onChange={(event) => setStockItemDraft({ ...stockItemDraft, name: event.target.value })} />
            </FormField>
            <div className="form-field auto-sku-note">
              <span>SKU / item code</span>
              <strong>{editingStockItem?.sku || 'Generated automatically'}</strong>
              <small>{editingStockItem ? 'This item code stays the same.' : 'A unique code will be assigned when saved.'}</small>
            </div>
            <FormField label="Category">
              <select
                value={stockCategoryCustomMode ? '__custom__' : stockItemDraft.category}
                onChange={(event) => {
                  const value = event.target.value
                  const customMode = value === '__custom__'
                  setStockCategoryCustomMode(customMode)
                  setStockItemDraft({
                    ...stockItemDraft,
                    category: customMode ? '' : value,
                  })
                  setFormError('')
                }}
              >
                <option value="">No category</option>
                {stockCategoryOptions.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
                <option value="__custom__">Add a custom category...</option>
              </select>
            </FormField>
            {stockCategoryCustomMode && (
              <FormField label="New category name">
                <input
                  required
                  maxLength={80}
                  value={stockItemDraft.category}
                  onChange={(event) => {
                    setStockItemDraft({ ...stockItemDraft, category: event.target.value })
                    setFormError('')
                  }}
                  placeholder="Type a new category"
                />
              </FormField>
            )}
            <FormField label="Description">
              <textarea rows={2} value={stockItemDraft.description} onChange={(event) => setStockItemDraft({ ...stockItemDraft, description: event.target.value })} />
            </FormField>
            {!editingStockItem && (
              <FormField label="Item type">
                <select value={stockItemDraft.item_type} onChange={(event) => setStockItemDraft({ ...stockItemDraft, item_type: event.target.value })}>
                  <option value="stock">Inventory item</option>
                  <option value="service">Non-stock service</option>
                </select>
              </FormField>
            )}
            <FormField label="Unit of measurement">
              <>
                <input
                  required
                  list="inventory-unit-suggestions"
                  maxLength={32}
                  value={stockItemDraft.unit}
                  onChange={(event) => setStockItemDraft({ ...stockItemDraft, unit: event.target.value })}
                  placeholder="e.g. bunch, kg, piece"
                />
                <datalist id="inventory-unit-suggestions">
                  {['each', 'piece', 'bunch', 'kg', 'g', 'L', 'ml', 'bottle', 'carton', 'packet', 'box', 'bag', 'crate', 'metre'].map((unit) =>
                    <option key={unit} value={unit} />,
                  )}
                </datalist>
              </>
            </FormField>
            {editingStockItem && (
              <small className="inventory-unit-warning">
                Changing the unit does not convert the current quantity or past movements.
              </small>
            )}
            <div className="form-field auto-sku-note">
              <span>Average unit cost</span>
              <strong>
                {editingStockItem
                  ? formatUGX(Number(editingStockItem.average_cost || 0))
                  : 'Set when stock is received'}
              </strong>
              <small>Enter the purchase cost when adding stock; average cost and valuation update from stock receipts.</small>
            </div>
            <FormField label="Primary stock location">
              <select
                value={stockItemDraft.storage_location}
                onChange={(event) => setStockItemDraft({ ...stockItemDraft, storage_location: event.target.value })}
              >
                <option value="">No default location</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>{location.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Preferred supplier (optional)">
              <select
                value={stockItemDraft.preferred_supplier}
                onChange={(event) => setStockItemDraft({ ...stockItemDraft, preferred_supplier: event.target.value })}
              >
                <option value="">No preferred supplier</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </select>
            </FormField>
            {editingStockItem && (
              <small className="inventory-unit-warning">
                Changing the default location does not move existing stock between locations.
              </small>
            )}
            <FormField label="Linked sellable menu product">
              <select value={stockItemDraft.linked_menu_product} onChange={(event) => setStockItemDraft({ ...stockItemDraft, linked_menu_product: event.target.value })}>
                <option value="">Not linked</option>
                {menuProducts.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
            </FormField>
            <FormField label="Minimum stock">
              <input type="number" min="0" step="0.001" value={stockItemDraft.minimum} onChange={(event) => setStockItemDraft({ ...stockItemDraft, minimum: event.target.value })} />
            </FormField>
            <FormField label="Maximum stock">
              <input type="number" min="0" step="0.001" value={stockItemDraft.maximum} onChange={(event) => setStockItemDraft({ ...stockItemDraft, maximum: event.target.value })} />
            </FormField>
            <FormField label="Reorder quantity">
              <input type="number" min="0" step="0.001" value={stockItemDraft.reorder_quantity} onChange={(event) => setStockItemDraft({ ...stockItemDraft, reorder_quantity: event.target.value })} />
            </FormField>
            <FormField label="Tracking method">
              <select value={stockItemDraft.tracking_method} onChange={(event) => setStockItemDraft({ ...stockItemDraft, tracking_method: event.target.value })}>
                <option value="standard">Standard</option>
                <option value="batch_expiry">Batch and expiry</option>
                <option value="serialized">Serialized</option>
              </select>
            </FormField>
            <FormActions
              onCancel={closeStockItemModal}
              saving={saving || stockImageProcessing}
              submitLabel={editingStockItem ? 'Save changes' : 'Create stock item'}
            />
          </form>
        </Modal>
      )}

      {selectedStockItem && (
        <Modal
          title={selectedStockItem.name}
          subtitle={`${selectedStockItem.sku || 'No SKU'} · ${selectedStockItem.category || 'Uncategorised'}`}
          onClose={() => setSelectedStockItem(null)}
        >
          {stockDetailLoading ? <LoadingState label="Loading stock item…" /> : (
            <div className="inventory-stock-detail">
              {selectedStockItem.image_url && <img src={selectedStockItem.image_url} alt={selectedStockItem.name} />}
              <div className="inventory-movement-detail-grid">
                <div><span>Available quantity</span><strong>{formatNumber(selectedStockItem.available_quantity ?? selectedStockItem.quantity)} {selectedStockItem.unit}</strong></div>
                <div><span>Reserved quantity</span><strong>{formatNumber(selectedStockItem.reserved_quantity ?? '0')}</strong></div>
                <div><span>Minimum / Maximum</span><strong>{formatNumber(selectedStockItem.minimum)} / {formatNumber(selectedStockItem.maximum)}</strong></div>
                <div><span>Reorder quantity</span><strong>{formatNumber(selectedStockItem.reorder_quantity)}</strong></div>
                <div><span>Average unit cost</span><strong>{formatUGX(Number(selectedStockItem.average_cost || 0))}</strong></div>
                <div><span>Total valuation</span><strong>{formatUGX(Number(selectedStockItem.stock_value || 0))}</strong></div>
                <div><span>Preferred supplier</span><strong>{selectedStockItem.preferred_supplier || '—'}</strong></div>
                <div><span>Primary location</span><strong>{selectedStockItem.storage_location || '—'}</strong></div>
                <div><span>Tracking method</span><strong>{selectedStockItem.tracking_method || 'standard'}</strong></div>
                <div><span>Linked menu product</span><strong>{selectedStockItem.linked_menu_product_name || '—'}</strong></div>
              </div>
              <form className="inventory-quick-restock" onSubmit={submitQuickRestock}>
                <div>
                  <strong>Add stock quantity</strong>
                  <small>Enter the quantity and purchase cost received to update stock valuation.</small>
                </div>
                {quickRestockError && <p className="form-error" role="alert">{quickRestockError}</p>}
                <div className="inventory-quick-restock-fields">
                  <FormField label={`Quantity to add (${selectedStockItem.unit || 'units'})`}>
                    <input
                      required
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={quickRestockQuantity}
                      onChange={(event) => {
                        setQuickRestockQuantity(event.target.value)
                        setQuickRestockError('')
                      }}
                    />
                  </FormField>
                  <FormField label="Unit purchase cost (UGX)">
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={quickRestockUnitCost}
                      onChange={(event) => setQuickRestockUnitCost(event.target.value)}
                    />
                  </FormField>
                  <FormField label="Inventory location">
                    <select
                      required
                      value={quickRestockLocation}
                      onChange={(event) => {
                        setQuickRestockLocation(event.target.value)
                        setQuickRestockError('')
                      }}
                    >
                      <option value="">Select location</option>
                      {locations.map((location) => (
                        <option key={location.id} value={location.id}>{location.name}</option>
                      ))}
                    </select>
                  </FormField>
                </div>
                <button className="button button-primary" type="submit" disabled={saving || !locations.length}>
                  {saving ? 'Adding stock…' : 'Add stock'}
                </button>
                {!locations.length && <small>Add an inventory location before receiving stock.</small>}
              </form>
              {selectedStockItem.description && <p className="inventory-stock-description">{selectedStockItem.description}</p>}
              <div className="inventory-movement-detail-actions">
                <button type="button" className="button button-primary" onClick={() => {
                  setSelectedStockItem(null)
                  openMovement('in', selectedStockItem.id, selectedStockItem.storage_location_id)
                }}><ArrowDownToLine size={15} /> Restock</button>
                <button type="button" className="button button-outline" onClick={() => {
                  setSelectedStockItem(null)
                  openMovement('out', selectedStockItem.id, selectedStockItem.storage_location_id)
                }}><ArrowUpFromLine size={15} /> Stock Out</button>
                <button type="button" className="button button-outline" onClick={() => {
                  setSelectedStockItem(null)
                  openMovement('adjustment', selectedStockItem.id, selectedStockItem.storage_location_id)
                }}><Scale size={15} /> Set physical count</button>
                <button type="button" className="button button-outline" onClick={editStockItem}>
                  <Pencil size={15} /> Edit item
                </button>
                <button type="button" className="button button-outline" onClick={() => setActiveTab('movements')}>
                  View Movement History
                </button>
              </div>
              {selectedStockItem.batches?.length > 0 && (
                <div className="table-shell">
                  <table>
                    <thead><tr><th>Batch</th><th>Location</th><th>Remaining</th><th>Expiry</th><th>Supplier</th></tr></thead>
                    <tbody>
                      {selectedStockItem.batches.map((batch: any) => (
                        <tr key={batch.id}>
                          <td>{batch.batch_number}</td><td>{batch.location}</td><td>{formatNumber(batch.quantity_remaining)}</td>
                          <td>{batch.expiry_date || '—'}</td><td>{batch.supplier || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {(dialog === 'in' || dialog === 'out' || dialog === 'adjustment') && (
        <Modal
          title={dialog === 'in' ? 'Receive stock' : dialog === 'out' ? 'Issue stock' : 'Adjust stock'}
          subtitle="Every posted operation creates an immutable stock movement."
          onClose={() => setDialog(null)}
        >
          <form className="editor-form" onSubmit={submitMovement}>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormField label="Inventory item">
              <select value={movementDraft.item} onChange={(event) => {
                const item = stock.find((row) => String(row.id) === event.target.value)
                setMovementDraft({
                  ...movementDraft,
                  item: event.target.value,
                  location: String(item?.storage_location_id ?? locations[0]?.id ?? ''),
                  batch: '',
                })
              }}>
                <option value="">Select item</option>
                {stock.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Inventory location">
              <select value={movementDraft.location} onChange={(event) => setMovementDraft({ ...movementDraft, location: event.target.value, batch: '' })}>
                <option value="">Select location</option>
                {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <div className="inventory-location-customizer">
              <button
                type="button"
                className="button button-outline"
                aria-expanded={locationFormOpen}
                onClick={() => {
                  setLocationFormOpen((open) => !open)
                  setLocationError('')
                }}
              >
                {locationFormOpen ? 'Cancel adding location' : 'Add custom location'}
              </button>
              {locationFormOpen && (
                <div className="inventory-location-custom-form">
                  <div className="inventory-location-suggestions">
                    <span>Suggestions</span>
                    {inventoryLocationSuggestions.map((suggestion) => {
                      const exists = locations.some(
                        (location) => location.name.toLowerCase() === suggestion.name.toLowerCase(),
                      )
                      return (
                        <button
                          key={suggestion.name}
                          type="button"
                          className="button button-outline"
                          disabled={exists || locationSaving}
                          onClick={() => {
                            setLocationNameDraft(suggestion.name)
                            setLocationTypeDraft(suggestion.locationType)
                            setLocationError('')
                          }}
                        >
                          {suggestion.name}{exists ? ' · Added' : ''}
                        </button>
                      )
                    })}
                  </div>
                  <div className="inventory-location-fields">
                    <FormField label="Location name">
                      <input
                        maxLength={120}
                        value={locationNameDraft}
                        onChange={(event) => {
                          setLocationNameDraft(event.target.value)
                          setLocationError('')
                        }}
                        placeholder="Enter your own location"
                      />
                    </FormField>
                    <FormField label="Location type">
                      <select
                        value={locationTypeDraft}
                        onChange={(event) => setLocationTypeDraft(event.target.value)}
                      >
                        <option value="store">Main store</option>
                        <option value="kitchen">Kitchen</option>
                        <option value="restaurant">Restaurant</option>
                        <option value="department">Department</option>
                      </select>
                    </FormField>
                  </div>
                  {locationError && <p className="form-error" role="alert">{locationError}</p>}
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={locationSaving || !locationNameDraft.trim()}
                    onClick={() => void createInventoryLocation()}
                  >
                    {locationSaving ? 'Adding…' : 'Add location'}
                  </button>
                </div>
              )}
            </div>
            {dialog === 'out' && (
              <FormField label="Batch (optional)">
                <select value={movementDraft.batch} onChange={(event) => setMovementDraft({ ...movementDraft, batch: event.target.value })}>
                  <option value="">Any available batch</option>
                  {(stock.find((row) => String(row.id) === movementDraft.item)?.batches ?? [])
                    .filter((batch: any) => String(batch.location_id) === movementDraft.location)
                    .map((batch: any) => (
                      <option key={batch.id} value={batch.id}>
                        {batch.number}{batch.expiry_date ? ` · expires ${batch.expiry_date}` : ''} · {formatNumber(batch.quantity_remaining)} remaining
                      </option>
                    ))}
                </select>
              </FormField>
            )}
            {dialog === 'adjustment' ? (
              <FormField label={`Actual physical quantity (${stock.find((row) => String(row.id) === movementDraft.item)?.unit || 'units'})`}>
                <input type="number" min="0" step="0.001" value={movementDraft.actual_quantity} onChange={(event) => setMovementDraft({ ...movementDraft, actual_quantity: event.target.value })} />
              </FormField>
            ) : (
              <FormField label={`${dialog === 'in' ? 'Quantity to receive' : 'Quantity to issue'} (${stock.find((row) => String(row.id) === movementDraft.item)?.unit || 'units'})`}>
                <input required type="number" min="0.001" step="0.001" value={movementDraft.quantity} onChange={(event) => setMovementDraft({ ...movementDraft, quantity: event.target.value })} />
              </FormField>
            )}
            {dialog === 'in' && (
              <FormField label="Unit purchase cost (UGX)">
                <input required type="number" min="0" step="0.01" value={movementDraft.unit_cost} onChange={(event) => setMovementDraft({ ...movementDraft, unit_cost: event.target.value })} />
              </FormField>
            )}
            <FormField label="Reason">
              <input required value={movementDraft.reason} onChange={(event) => setMovementDraft({ ...movementDraft, reason: event.target.value })} placeholder="e.g. opening stock, kitchen issue" />
            </FormField>
            {(dialog === 'out' || dialog === 'adjustment') && (
              <FormField label="Department">
                <input value={movementDraft.department} onChange={(event) => setMovementDraft({ ...movementDraft, department: event.target.value })} placeholder="Optional department" />
              </FormField>
            )}
            <FormActions
              onCancel={() => setDialog(null)}
              saving={saving}
              submitLabel={dialog === 'in' ? 'Receive stock' : dialog === 'out' ? 'Issue stock' : 'Save physical count'}
            />
          </form>
        </Modal>
      )}

      {dialog === 'loss' && (
        <Modal title="Record stock loss" subtitle="The loss will decrease inventory and appear in stock-loss records." onClose={() => setDialog(null)}>
          <form className="editor-form" onSubmit={submitLoss}>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormField label="Inventory item">
              <select value={lossDraft.item} onChange={(event) => setLossDraft({ ...lossDraft, item: event.target.value, batch: '' })}>
                <option value="">Select item</option>
                {stock.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Location">
              <select value={lossDraft.location} onChange={(event) => setLossDraft({ ...lossDraft, location: event.target.value, batch: '' })}>
                <option value="">Select location</option>
                {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Batch (optional)">
              <select value={lossDraft.batch} onChange={(event) => setLossDraft({ ...lossDraft, batch: event.target.value })}>
                <option value="">Any available batch</option>
                {(stock.find((row) => String(row.id) === lossDraft.item)?.batches ?? [])
                  .filter((batch: any) => String(batch.location_id) === lossDraft.location)
                  .map((batch: any) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.number}{batch.expiry_date ? ` · expires ${batch.expiry_date}` : ''} · {formatNumber(batch.quantity_remaining)} remaining
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Quantity lost">
              <input required type="number" min="0.001" step="0.001" value={lossDraft.quantity} onChange={(event) => setLossDraft({ ...lossDraft, quantity: event.target.value })} />
            </FormField>
            <FormField label="Reason">
              <select value={lossDraft.reason} onChange={(event) => setLossDraft({ ...lossDraft, reason: event.target.value })}>
                <option value="damaged">Damaged</option>
                <option value="expired">Expired</option>
                <option value="missing">Missing</option>
                <option value="theft">Theft</option>
                <option value="spoilage">Spoilage</option>
                <option value="wastage">Preparation wastage</option>
              </select>
            </FormField>
            <FormField label="Department">
              <input value={lossDraft.department} onChange={(event) => setLossDraft({ ...lossDraft, department: event.target.value })} />
            </FormField>
            <FormField label="Notes">
              <textarea rows={3} value={lossDraft.notes} onChange={(event) => setLossDraft({ ...lossDraft, notes: event.target.value })} />
            </FormField>
            <FormActions
              onCancel={() => setDialog(null)}
              saving={saving}
              submitLabel="Record loss"
            />
          </form>
        </Modal>
      )}

      {dialog === 'transfer' && (
        <Modal
          title="Transfer stock between locations"
          subtitle="Posts a linked transfer-out and transfer-in movement atomically."
          onClose={() => setDialog(null)}
        >
          <form className="editor-form" onSubmit={submitTransfer}>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormField label="Inventory item">
              <select value={transferDraft.item} onChange={(event) => setTransferDraft({ ...transferDraft, item: event.target.value })}>
                <option value="">Select item</option>
                {stock.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Source location">
              <select value={transferDraft.source_location} onChange={(event) => setTransferDraft({ ...transferDraft, source_location: event.target.value })}>
                <option value="">Select source</option>
                {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Destination location">
              <select value={transferDraft.destination_location} onChange={(event) => setTransferDraft({ ...transferDraft, destination_location: event.target.value })}>
                <option value="">Select destination</option>
                {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Quantity">
              <input required type="number" min="0.001" step="0.001" value={transferDraft.quantity} onChange={(event) => setTransferDraft({ ...transferDraft, quantity: event.target.value })} />
            </FormField>
            <FormField label="Reason / notes">
              <textarea rows={3} value={transferDraft.notes} onChange={(event) => setTransferDraft({ ...transferDraft, notes: event.target.value })} />
            </FormField>
            <FormActions onCancel={() => setDialog(null)} saving={saving} submitLabel="Post transfer" />
          </form>
        </Modal>
      )}

      {dialog === 'customer_return' && (
        <Modal
          title="Receive customer return"
          subtitle="A manager must approve the item for resale before it is added to stock."
          onClose={() => setDialog(null)}
        >
          <form className="editor-form" onSubmit={submitCustomerReturn}>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <FormField label="Inventory item">
              <select value={customerReturnDraft.item} onChange={(event) => setCustomerReturnDraft({ ...customerReturnDraft, item: event.target.value })}>
                <option value="">Select item</option>
                {stock.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Inventory location">
              <select value={customerReturnDraft.location} onChange={(event) => setCustomerReturnDraft({ ...customerReturnDraft, location: event.target.value })}>
                <option value="">Select location</option>
                {locations.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </FormField>
            <FormField label="Quantity approved for resale">
              <input required type="number" min="0.001" step="0.001" value={customerReturnDraft.quantity} onChange={(event) => setCustomerReturnDraft({ ...customerReturnDraft, quantity: event.target.value })} />
            </FormField>
            <FormField label="Original order / receipt reference">
              <input value={customerReturnDraft.source_reference} onChange={(event) => setCustomerReturnDraft({ ...customerReturnDraft, source_reference: event.target.value })} />
            </FormField>
            <FormField label="Reason">
              <textarea required rows={3} value={customerReturnDraft.reason} onChange={(event) => setCustomerReturnDraft({ ...customerReturnDraft, reason: event.target.value })} />
            </FormField>
            <FormActions onCancel={() => setDialog(null)} saving={saving} submitLabel="Approve and receive" />
          </form>
        </Modal>
      )}

      {selectedMovement && (
        <Modal
          title={`Movement ${selectedMovement.reference}`}
          subtitle="Posted inventory movements are preserved; corrections must be recorded as new movements."
          onClose={() => {
            setSelectedMovement(null)
            setMovementDetail(null)
          }}
        >
          {movementDetailLoading ? (
            <LoadingState label="Loading movement details…" />
          ) : movementDetail ? (
            <div className="inventory-movement-detail">
              {movementDetail.product_image && (
                <img
                  className="inventory-movement-detail-image"
                  src={movementDetail.product_image}
                  alt={movementDetail.item}
                />
              )}
              <div className="inventory-movement-detail-grid">
                <div><span>Movement reference</span><strong>{movementDetail.reference}</strong></div>
                <div><span>Product / SKU</span><strong>{movementDetail.item} · {movementDetail.sku || 'No SKU'}</strong></div>
                <div><span>Category</span><strong>{movementDetail.category || '—'}</strong></div>
                <div><span>Movement type</span><strong>{movementDetail.movement_label}</strong></div>
                <div><span>Quantity received</span><strong>{formatNumber(movementDetail.quantity_in)}</strong></div>
                <div><span>Quantity issued</span><strong>{formatNumber(movementDetail.quantity_out)}</strong></div>
                <div><span>Previous balance</span><strong>{formatNumber(movementDetail.previous_balance)}</strong></div>
                <div><span>New balance</span><strong>{formatNumber(movementDetail.new_balance)}</strong></div>
                <div><span>Unit cost</span><strong>{formatUGX(Number(movementDetail.unit_cost))}</strong></div>
                <div><span>Total transaction value</span><strong>{formatUGX(Number(movementDetail.total_value))}</strong></div>
                <div><span>Related transaction</span><strong>{movementDetail.related_transaction.reference || movementDetail.related_transaction.type || '—'}</strong></div>
                <div><span>Supplier</span><strong>{movementDetail.supplier || '—'}</strong></div>
                <div><span>Reason</span><strong>{movementDetail.reason || '—'}</strong></div>
                <div><span>Inventory location</span><strong>{movementDetail.location}</strong></div>
                <div><span>Department</span><strong>{movementDetail.department || '—'}</strong></div>
                <div><span>Batch number</span><strong>{movementDetail.batch_number || '—'}</strong></div>
                <div><span>Expiry date</span><strong>{movementDetail.expiry_date || '—'}</strong></div>
                <div><span>Date and time</span><strong>{new Date(movementDetail.created_at).toLocaleString()}</strong></div>
                <div><span>Performed by</span><strong>{movementDetail.created_by}</strong></div>
                <div><span>Approved by</span><strong>{movementDetail.approved_by || '—'}</strong></div>
                <div><span>Status</span><strong>{movementDetail.status}</strong></div>
              </div>
              {movementDetail.supporting_document && (
                <a
                  className="button button-outline"
                  href={movementDetail.supporting_document}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} /> Supporting document
                </a>
              )}
              <div className="inventory-movement-detail-actions">
                {movementDetail.related_transaction.type === 'order' && (
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => onNavigateToTransaction?.(
                      'orders',
                      movementDetail.related_transaction.reference,
                      'order',
                    )}
                  >
                    <ExternalLink size={15} /> Open Orders
                  </button>
                )}
                {['goods_receipt', 'purchase_return'].includes(movementDetail.related_transaction.type) && (
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => onNavigateToTransaction?.(
                      'purchases',
                      movementDetail.related_transaction.type === 'purchase_return'
                        ? movementDetail.related_transaction.purchase_order ?? movementDetail.related_transaction.reference
                        : movementDetail.related_transaction.reference,
                      movementDetail.related_transaction.type,
                    )}
                  >
                    <ExternalLink size={15} /> Open Purchases & Suppliers
                  </button>
                )}
                <button type="button" className="button button-outline" onClick={() => window.print()}>
                  <Printer size={15} /> Print movement details
                </button>
              </div>
            </div>
          ) : (
            <EmptyState title="Movement details unavailable" description="The ledger row remains available; try loading its details again." />
          )}
        </Modal>
      )}

      {selectedReportRow && (
        <Modal
          title={`Source transactions: ${String(selectedReportRow.item ?? selectedReportRow.product ?? selectedReportRow.reference ?? 'Report row')}`}
          subtitle="Transactions are read from the inventory movement ledger and related count or batch records."
          onClose={() => setSelectedReportRow(null)}
        >
          {transactionsLoading ? (
            <LoadingState label="Loading source transactions…" />
          ) : reportTransactions.length ? (
            <div className="table-shell inventory-report-detail-table">
              <table>
                <thead>
                  <tr>
                    {Object.keys(reportTransactions[0]).map((key) => (
                      <th key={key}>{key.replaceAll('_', ' ')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportTransactions.map((row, index) => (
                    <tr key={String(row.transaction_id ?? index)}>
                      {Object.entries(row).map(([key, value]) => (
                        <td key={key}>{displayReportValue(key, value)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No source transactions found"
              description="This summary row has no matching movements in the selected date range."
            />
          )}
        </Modal>
      )}
    </div>
  )
}
