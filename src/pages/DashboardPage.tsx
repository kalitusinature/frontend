import { useEffect, useState } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  BedDouble,
  Clock3,
  Moon,
  Package,
  RefreshCw,
  Sun,
  Sunrise,
  TrendingUp,
  UtensilsCrossed,
} from 'lucide-react'
import { api } from '../api'
import type {
  DashboardData,
  InventoryOverviewSummary,
  OrderStatus,
} from '../types'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeading,
  PageLoadingScreen,
  StatusPill,
} from '../components/ui'
import type { PageId } from '../App'
import {
  formatDateTime,
  formatUGX,
  reservationStatusLabels,
} from '../utils'

const orderFlowStatuses: { status: OrderStatus; label: string }[] = [
  { status: 'new', label: 'New' },
  { status: 'accepted', label: 'Confirmed' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'ready', label: 'Ready' },
  { status: 'completed', label: 'Delivered' },
  { status: 'cancelled', label: 'Cancelled' },
]

function getTimeGreeting() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function formatGreetingName(name: string) {
  const firstName = name.trim().split('@')[0].replace(/[._-]+/g, ' ')
  return firstName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ') || 'there'
}

export function DashboardPage({
  token,
  onNavigate,
  greetingName,
  canViewOrders,
  canViewReservations,
  canViewProducts,
  canViewInventory,
}: {
  token: string
  onNavigate: (page: PageId) => void
  greetingName: string
  canViewOrders: boolean
  canViewReservations: boolean
  canViewProducts: boolean
  canViewInventory: boolean
}) {
  const [greeting] = useState(getTimeGreeting)
  const [refreshKey, setRefreshKey] = useState(0)
  const [result, setResult] = useState<{
    key: string
    data?: DashboardData
    error?: string
  } | null>(null)
  const [inventoryResult, setInventoryResult] = useState<{
    key: string
    data?: InventoryOverviewSummary
    error?: string
  } | null>(null)
  const requestKey = `${token}:${refreshKey}`
  const data = result?.key === requestKey ? result.data ?? null : null
  const error = result?.key === requestKey ? result.error ?? '' : ''
  const loading = result?.key !== requestKey
  const inventoryData =
    inventoryResult?.key === requestKey ? inventoryResult.data ?? null : null
  const inventoryError =
    inventoryResult?.key === requestKey ? inventoryResult.error ?? '' : ''
  const inventoryLoading =
    canViewInventory && inventoryResult?.key !== requestKey
  const hasOperationsAccess =
    canViewOrders || canViewReservations || canViewProducts || canViewInventory
  const hasAllMetricAccess =
    canViewOrders && canViewReservations && canViewProducts && canViewInventory
  const greetingNameLabel = formatGreetingName(greetingName)
  const GreetingIcon =
    greeting === 'Good morning' ? Sunrise : greeting === 'Good afternoon' ? Sun : Moon
  const orderFlow = data
    ? orderFlowStatuses.flatMap(({ status, label }) => {
        const count = data.orders_by_status[status] ?? 0
        if (!count) return []
        const width = data.orders_total
          ? Math.max((count / data.orders_total) * 100, 5)
          : 0
        return [{ status, label, count, width }]
      })
    : []

  useEffect(() => {
    let active = true
    api.dashboard(token)
      .then((response) => {
        if (active) setResult({ key: requestKey, data: response })
      })
      .catch((requestError: unknown) => {
        if (active) {
          setResult({
            key: requestKey,
            error: requestError instanceof Error ? requestError.message : 'Could not load dashboard.',
          })
        }
      })
    if (canViewInventory) {
      api.inventoryOverview(token)
        .then((response) => {
          if (active) setInventoryResult({ key: requestKey, data: response })
        })
        .catch((requestError: unknown) => {
          if (active) {
            setInventoryResult({
              key: requestKey,
              error:
                requestError instanceof Error
                  ? requestError.message
                  : 'Could not load inventory summary.',
            })
          }
        })
    }
    return () => {
      active = false
    }
  }, [token, requestKey, canViewInventory])

  const load = () => setRefreshKey((value) => value + 1)
  const inventoryValue = inventoryData
    ? Number(inventoryData.metrics.inventory_value)
    : null
  const inventoryValueLabel =
    inventoryValue !== null && Number.isFinite(inventoryValue)
      ? formatUGX(inventoryValue)
      : inventoryLoading
        ? '…'
        : 'Unavailable'

  return (
    <>
      <div className="dashboard-heading-wrap">
        <PageHeading
          eyebrow="OPERATIONS"
          title="Operations overview"
          description="A live summary of orders, guest stays, menu, and inventory."
          action={
            <button
              className="button button-outline"
              onClick={load}
              disabled={loading || inventoryLoading}
            >
              <RefreshCw
                size={16}
                className={loading || inventoryLoading ? 'spin' : ''}
              />
              Refresh
            </button>
          }
        />
      </div>
      {error && <ErrorState message={error} retry={load} />}
      {loading && !data ? (
        <>
          <LoadingState label="Gathering your resort overview…" />
          <PageLoadingScreen label="Gathering your resort overview…" />
        </>
      ) : data ? (
        <>
          {!hasOperationsAccess && (
            <EmptyState
              title="No operations access"
              description="Ask an administrator to grant access to Orders, Reservations, or Products & Inventory."
            />
          )}
          {hasOperationsAccess && (
            <>
              <section className="dashboard-greeting-card" aria-label="Daily greeting">
                <div className="dashboard-greeting-copy">
                  <span className="dashboard-greeting-eyebrow">WELCOME BACK</span>
                  <h2>{greeting}, {greetingNameLabel}</h2>
                  <p>Hope your day is going well. Here&apos;s the latest across Kalitusi.</p>
                </div>
                <span className="dashboard-greeting-icon" aria-hidden="true">
                  <GreetingIcon size={28} strokeWidth={1.8} />
                </span>
              </section>
              <div className={`metric-grid${hasAllMetricAccess ? ' metric-grid-four' : ''}`}>
              {canViewOrders && (
                <MetricCard
                  label="New orders"
                  value={data.new_orders}
                  note={`${data.orders_total.toLocaleString('en-UG')} orders received`}
                  icon={<Clock3 size={19} />}
                  tone="amber"
                  onClick={() => onNavigate('orders')}
                />
              )}
              {canViewReservations && (
                <MetricCard
                  label="Pending stays"
                  value={data.pending_reservations}
                  note={`${data.reservations_total.toLocaleString('en-UG')} total reservations`}
                  icon={<BedDouble size={19} />}
                  tone="blue"
                  onClick={() => onNavigate('reservations')}
                />
              )}
              {canViewProducts && (
                <MetricCard
                  label="Menu products"
                  value={data.products_total}
                  note={`${data.categories_total.toLocaleString('en-UG')} categories`}
                  icon={<UtensilsCrossed size={19} />}
                  tone="green"
                  onClick={() => onNavigate('products')}
                />
              )}
              {canViewInventory && (
                <MetricCard
                  label="Inventory value"
                  value={inventoryValueLabel}
                  note={
                    inventoryData
                      ? `${inventoryData.metrics.low_stock} low stock · ${inventoryData.metrics.out_of_stock} out of stock`
                      : inventoryError
                        ? 'Inventory summary unavailable'
                        : 'Loading stock summary'
                  }
                  icon={<Package size={19} />}
                  tone="violet"
                  compactValue
                  onClick={() => onNavigate('products')}
                />
              )}
              </div>
            </>
          )}

          {(canViewOrders || canViewReservations) && (
            <section className="panel dashboard-trend-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">OPERATIONS TREND</span>
                  <h2>Orders and reservations</h2>
                </div>
                <span className="trend-period">Last 14 days</span>
              </div>
              <div className="dashboard-trend-legend" aria-hidden="true">
                {canViewOrders && (
                  <span><i className="trend-legend-orders" />Orders</span>
                )}
                {canViewReservations && (
                  <span><i className="trend-legend-reservations" />Reservations</span>
                )}
              </div>
              {data.activity_trend ? (
                <ActivityTrendChart
                  data={data.activity_trend}
                  showOrders={canViewOrders}
                  showReservations={canViewReservations}
                />
              ) : (
                <div className="dashboard-trend-empty">
                  <TrendingUp size={18} />
                  <span>Trend history is not available from the dashboard service.</span>
                </div>
              )}
            </section>
          )}

          {(canViewOrders || canViewInventory) && (
            <div
              className={`dashboard-grid${canViewOrders && canViewInventory ? '' : ' dashboard-grid-single'}`}
            >
              {canViewOrders && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">ORDER FLOW</span>
                      <h2>Orders by status</h2>
                    </div>
                    <button className="text-button" onClick={() => onNavigate('orders')}>
                      View orders <ArrowRight size={15} />
                    </button>
                  </div>
                  {orderFlow.length ? (
                    <div className="order-flow-list">
                      {orderFlow.map(({ status, label, count, width }) => (
                        <div className="flow-row" key={status}>
                          <span>{label}</span>
                          <div className="flow-track">
                            <div
                              className={`flow-fill flow-${status}`}
                              style={{ width: `${width}%` }}
                            />
                          </div>
                          <strong>{count}</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      title="No orders yet"
                      description="Order activity will appear here when guests place an order."
                    />
                  )}
                  <div className="flow-footnote">
                    <ArrowDownRight size={15} />
                    <span>Keep new orders moving so guests aren’t waiting.</span>
                  </div>
                </section>
              )}

              {canViewInventory && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">STOCK OVERVIEW</span>
                      <h2>Inventory health</h2>
                    </div>
                    <button className="text-button" onClick={() => onNavigate('products')}>
                      View inventory <ArrowRight size={15} />
                    </button>
                  </div>
                  {inventoryError ? (
                    <ErrorState message={inventoryError} retry={load} />
                  ) : inventoryData ? (
                    <div className="inventory-dashboard-stats">
                      <InventoryStat
                        label="Low stock"
                        value={inventoryData.metrics.low_stock}
                        tone="amber"
                      />
                      <InventoryStat
                        label="Out of stock"
                        value={inventoryData.metrics.out_of_stock}
                        tone="red"
                      />
                      <InventoryStat
                        label="Expiring soon"
                        value={inventoryData.metrics.expiring_items}
                        tone="blue"
                      />
                    </div>
                  ) : (
                    <LoadingState label="Loading stock summary…" />
                  )}
                  {!inventoryError && (
                    <div className="flow-footnote">
                      <Package size={15} />
                      <span>
                        Inventory value is calculated from current stock and unit cost.
                      </span>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {(canViewOrders || canViewReservations) && (
            <div
              className={`dashboard-grid dashboard-grid-bottom${canViewOrders && canViewReservations ? '' : ' dashboard-grid-single'}`}
            >
              {canViewOrders && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">LATEST ACTIVITY</span>
                      <h2>Recent orders</h2>
                    </div>
                    <button className="text-button" onClick={() => onNavigate('orders')}>
                      All orders <ArrowRight size={15} />
                    </button>
                  </div>
                  {data.recent_orders.length ? (
                    <div className="compact-list">
                      {data.recent_orders.map((order) => (
                        <button
                          className="compact-row"
                          key={order.id}
                          onClick={() => onNavigate('orders')}
                        >
                          <span className="compact-icon"><UtensilsCrossed size={16} /></span>
                          <span className="compact-main">
                            <strong>{order.number}</strong>
                            <small>{order.guest_name} · {formatDateTime(order.created_at)}</small>
                          </span>
                          <span className="compact-total">{formatUGX(order.total_ugx)}</span>
                          <StatusPill
                            status={order.status}
                            label={
                              order.status === 'completed'
                                ? 'Delivered'
                                : order.status === 'accepted'
                                  ? 'Confirmed'
                                  : undefined
                            }
                          />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <EmptyState title="No orders yet" description="New food orders will show here." />
                  )}
                </section>
              )}

              {canViewReservations && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">GUEST STAYS</span>
                      <h2>Recent reservations</h2>
                    </div>
                    <button className="text-button" onClick={() => onNavigate('reservations')}>
                      All stays <ArrowRight size={15} />
                    </button>
                  </div>
                  {data.recent_reservations.length ? (
                    <div className="compact-list">
                      {data.recent_reservations.map((reservation) => (
                        <button
                          className="compact-row"
                          key={reservation.id}
                          onClick={() => onNavigate('reservations')}
                        >
                          <span className="compact-icon compact-icon-blue"><BedDouble size={16} /></span>
                          <span className="compact-main">
                            <strong>{reservation.guest_name}</strong>
                            <small>{reservation.lodge_name} · {reservation.check_in}</small>
                          </span>
                          <StatusPill
                            status={reservation.status}
                            label={reservationStatusLabels[reservation.status]}
                          />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <EmptyState title="No reservations yet" description="Guest stay requests will show here." />
                  )}
                </section>
              )}
            </div>
          )}
          {canViewProducts && (
            <div className="dashboard-footnote">
              <span className="online-dot" />
              Menu overview: {data.categories_total} categories
            </div>
          )}
        </>
      ) : null}
    </>
  )
}

function MetricCard({
  label,
  value,
  note,
  icon,
  tone,
  compactValue,
  onClick,
}: {
  label: string
  value: number | string
  note: string
  icon: React.ReactNode
  tone: string
  compactValue?: boolean
  onClick: () => void
}) {
  return (
    <button className="metric-card" onClick={onClick}>
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon metric-${tone}`}>{icon}</span>
      </div>
      <strong className={`metric-value${compactValue ? ' metric-value-compact' : ''}`}>
        {typeof value === 'number' ? value.toLocaleString('en-UG') : value}
      </strong>
      <span className="metric-note">{note}</span>
    </button>
  )
}

function InventoryStat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'amber' | 'red' | 'blue'
}) {
  return (
    <div className={`inventory-stat inventory-stat-${tone}`}>
      <strong>{value.toLocaleString('en-UG')}</strong>
      <span>{label}</span>
    </div>
  )
}

function ActivityTrendChart({
  data,
  showOrders,
  showReservations,
}: {
  data: NonNullable<DashboardData['activity_trend']>
  showOrders: boolean
  showReservations: boolean
}) {
  const width = 720
  const height = 220
  const left = 42
  const right = 704
  const top = 14
  const bottom = 174
  const visibleValues = data.flatMap((day) => [
    ...(showOrders ? [day.orders] : []),
    ...(showReservations ? [day.reservations] : []),
  ])
  const maximum = Math.max(1, ...visibleValues)
  const ticks = [...new Set([
    maximum,
    Math.ceil(maximum * 2 / 3),
    Math.ceil(maximum / 3),
    0,
  ])]
  const x = (index: number) =>
    data.length <= 1
      ? left
      : left + (index / (data.length - 1)) * (right - left)
  const y = (value: number) =>
    bottom - (value / maximum) * (bottom - top)
  const series = [
    ...(showOrders
      ? [{ key: 'orders' as const, label: 'Orders', color: '#b9834f' }]
      : []),
    ...(showReservations
      ? [{ key: 'reservations' as const, label: 'Reservations', color: '#64869d' }]
      : []),
  ]
  const hasActivity = visibleValues.some((value) => value > 0)
  const dateMarkerIndexes = new Set(
    Array.from({ length: 5 }, (_, marker) =>
      Math.round((marker * (data.length - 1)) / 4),
    ),
  )
  const dateLabels = data.flatMap((day, index) => {
    if (!dateMarkerIndexes.has(index)) return []
    const [year, month, date] = day.date.split('-').map(Number)
    return [{
      date: day.date,
      label: new Date(year, month - 1, date).toLocaleDateString('en-UG', {
        day: 'numeric',
        month: 'short',
      }),
      position: data.length <= 1 ? 0 : (index / (data.length - 1)) * 100,
    }]
  })

  if (!hasActivity) {
    return (
      <div className="dashboard-trend-empty">
        <TrendingUp size={18} />
        <span>No order or reservation activity in the last 14 days.</span>
      </div>
    )
  }

  return (
    <>
      <svg
        className="activity-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Daily order and reservation totals over the last 14 days"
      >
        {ticks.map((tick) => (
          <line
            key={tick}
            x1={left}
            x2={right}
            y1={y(tick)}
            y2={y(tick)}
            className="trend-gridline"
          />
        ))}
        {series.map(({ key, label, color }) => {
          const points = data.map((day, index) => `${x(index)},${y(day[key])}`).join(' ')
          return (
            <g key={key}>
              <polyline
                points={points}
                fill="none"
                stroke={color}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {data.map((day, index) => (
                <circle
                  key={`${key}-${day.date}`}
                  cx={x(index)}
                  cy={y(day[key])}
                  r="3.5"
                  fill={color}
                >
                  <title>{`${label}: ${day[key]} on ${day.date}`}</title>
                </circle>
              ))}
            </g>
          )
        })}
      </svg>
      <div className="dashboard-trend-dates">
        {dateLabels.map(({ date, label, position }) => (
          <span key={date} style={{ left: `${position}%` }}>
            {label}
          </span>
        ))}
      </div>
    </>
  )
}
