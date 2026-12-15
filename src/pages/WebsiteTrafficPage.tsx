import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Activity,
  Clock3,
  Eye,
  Monitor,
  MousePointer2,
  RefreshCw,
  Smartphone,
  Tablet,
  UsersRound,
} from 'lucide-react'
import { api } from '../api'
import type { WebsiteTrafficDashboardData } from '../types'
import './WebsiteTrafficPage.css'

type TrafficRange = 7 | 30 | 90

const numberFormat = new Intl.NumberFormat()

const eventLabels: Record<string, string> = {
  page_view: 'Page view',
  heartbeat: 'Active heartbeat',
  click: 'Click',
  navigation: 'Navigation',
  outbound_click: 'Outbound click',
  form_start: 'Form started',
  form_submit: 'Form submitted',
  search: 'Search',
  product_view: 'Product viewed',
  cottage_view: 'Cottage viewed',
}

export function WebsiteTrafficPage({ token }: { token: string }) {
  const [range, setRange] = useState<TrafficRange>(30)
  const [data, setData] = useState<WebsiteTrafficDashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const reload = useCallback(() => setReloadKey((current) => current + 1), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.websiteTraffic(token, range)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((requestError: unknown) => {
        if (active) {
          setData(null)
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Unable to load website traffic.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [range, reloadKey, token])

  const metrics = data?.metrics

  return (
    <main className="traffic-page">
      <div className="traffic-heading">
        <div>
          <span className="traffic-eyebrow">WEBSITE INSIGHTS</span>
          <h1>Customer traffic</h1>
          <p>Understand visits, customer activity, and the pages guests explore.</p>
        </div>
        <div className="traffic-controls">
          <label>
            <span className="sr-only">Reporting period</span>
            <select
              value={range}
              onChange={(event) => setRange(Number(event.target.value) as TrafficRange)}
              aria-label="Reporting period"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </label>
          <button type="button" className="traffic-refresh" onClick={reload} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'traffic-spinning' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="traffic-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={reload}>Try again</button>
        </div>
      )}

      <section className="traffic-metrics" aria-label="Traffic overview">
        <MetricCard
          label="Unique visitors"
          value={metrics?.visitors}
          detail={`${numberFormat.format(metrics?.sessions ?? 0)} sessions`}
          icon={<UsersRound size={19} />}
          tone="teal"
          loading={loading}
        />
        <MetricCard
          label="Page views"
          value={metrics?.page_views}
          detail={`Last ${range} days`}
          icon={<Eye size={19} />}
          tone="blue"
          loading={loading}
        />
        <MetricCard
          label="Active now"
          value={metrics?.active_visitors}
          detail={`Seen in the last ${data?.active_window_minutes ?? 5} minutes`}
          icon={<Activity size={19} />}
          tone="green"
          loading={loading}
        />
        <MetricCard
          label="Active customers"
          value={metrics?.active_customers}
          detail={`${numberFormat.format(metrics?.customers_in_period ?? 0)} customers visited`}
          icon={<Clock3 size={19} />}
          tone="orange"
          loading={loading}
        />
      </section>

      <section className="traffic-secondary-metrics" aria-label="Customer totals">
        <span><strong>{formatMetric(metrics?.registered_customers, loading)}</strong> registered customers</span>
        <span><strong>{formatMetric(metrics?.new_customers, loading)}</strong> new in this period</span>
        {data && (
          <span className="traffic-updated">
            Updated {new Date(data.generated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </span>
        )}
      </section>

      <div className="traffic-dashboard-grid">
        <section className="traffic-panel traffic-trend-panel">
          <PanelHeading title="Traffic over time" subtitle="Daily visitors and page views" />
          {data && <TrafficTrend rows={data.traffic_by_day} />}
          {!loading && !error && !data && <p className="traffic-empty">No traffic data is available yet.</p>}
        </section>
        <section className="traffic-panel traffic-pages-panel">
          <PanelHeading title="Most visited pages" subtitle="Ranked by page views" />
          {data?.top_pages.length ? (
            <div className="traffic-rank-list">
              {data.top_pages.map((page, index) => {
                const max = data.top_pages[0]?.page_views || 1
                return (
                  <div className="traffic-rank-row" key={page.page_path}>
                    <span className="traffic-rank-number">{index + 1}</span>
                    <div className="traffic-rank-content">
                      <div className="traffic-rank-label">
                        <strong title={page.page_path}>{page.page_path}</strong>
                        <span>{numberFormat.format(page.page_views)}</span>
                      </div>
                      <div className="traffic-bar"><span style={{ width: `${(page.page_views / max) * 100}%` }} /></div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : <EmptyOrLoading loading={loading} />}
        </section>
        <section className="traffic-panel">
          <PanelHeading title="Traffic sources" subtitle="Referring sites and direct visits" />
          {data?.referrers.length ? (
            <div className="traffic-simple-list">
              {data.referrers.map((source) => (
                <div key={source.name}>
                  <span title={source.name}>{source.name}</span>
                  <strong>{numberFormat.format(source.sessions)}</strong>
                </div>
              ))}
            </div>
          ) : <EmptyOrLoading loading={loading} />}
        </section>
        <section className="traffic-panel">
          <PanelHeading title="Devices" subtitle="Sessions by device type" />
          {data?.devices.length ? (
            <div className="traffic-devices">
              {data.devices.map(({ device_type: device, sessions }) => (
                <div key={device}>
                  <span className="traffic-device-icon">{deviceIcon(device)}</span>
                  <span className="traffic-device-name">{capitalize(device)}</span>
                  <strong>{numberFormat.format(sessions)}</strong>
                </div>
              ))}
            </div>
          ) : <EmptyOrLoading loading={loading} />}
        </section>
        <section className="traffic-panel">
          <PanelHeading title="Events" subtitle="What visitors do on the site" />
          {data?.events_by_type.length ? (
            <div className="traffic-simple-list">
              {data.events_by_type.map(({ event_name: name, count }) => (
                <div key={name}>
                  <span>{eventLabels[name] ?? name.replaceAll('_', ' ')}</span>
                  <strong>{numberFormat.format(count)}</strong>
                </div>
              ))}
            </div>
          ) : <EmptyOrLoading loading={loading} />}
        </section>
        <section className="traffic-panel traffic-recent-panel">
          <PanelHeading title="Recent activity" subtitle="Latest visitor events" />
          {data?.recent_events.length ? (
            <div className="traffic-table-wrap">
              <table className="traffic-table">
                <thead>
                  <tr><th>Activity</th><th>Page</th><th>Device</th><th>Time</th></tr>
                </thead>
                <tbody>
                  {data.recent_events.map((event, index) => (
                    <tr key={`${event.created_at}-${index}`}>
                      <td><span className="traffic-event-dot" />{eventLabels[event.event_name] ?? event.event_name}</td>
                      <td className="traffic-event-path" title={event.page_path}>{event.page_path}</td>
                      <td>{capitalize(event.session__device_type)}</td>
                      <td>{new Date(event.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyOrLoading loading={loading} />}
        </section>
      </div>

      <p className="traffic-privacy-note">
        Analytics use random browser-session IDs. Signed-in activity can be linked to a customer account. IP addresses, search terms, and form contents are not stored.
      </p>
    </main>
  )
}

function MetricCard({
  label,
  value,
  detail,
  icon,
  tone,
  loading,
}: {
  label: string
  value?: number
  detail: string
  icon: ReactNode
  tone: string
  loading: boolean
}) {
  return (
    <article className={`traffic-metric traffic-metric-${tone}`}>
      <span className="traffic-metric-icon">{icon}</span>
      <span className="traffic-metric-label">{label}</span>
      <strong>{formatMetric(value, loading)}</strong>
      <span className="traffic-metric-detail">{detail}</span>
    </article>
  )
}

function PanelHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="traffic-panel-heading">
      <div><h2>{title}</h2><p>{subtitle}</p></div>
    </div>
  )
}

function TrafficTrend({
  rows,
}: {
  rows: WebsiteTrafficDashboardData['traffic_by_day']
}) {
  const width = 720
  const height = 220
  const inset = 24
  const max = Math.max(1, ...rows.flatMap((row) => [row.page_views, row.visitors]))
  const pointsFor = (key: 'page_views' | 'visitors') =>
    rows.map((row, index) => {
      const x = inset + (index * (width - inset * 2)) / Math.max(1, rows.length - 1)
      const y = height - inset - (row[key] / max) * (height - inset * 2)
      return `${x},${y}`
    }).join(' ')
  const labelIndexes = new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])

  return (
    <div className="traffic-chart">
      <div className="traffic-chart-legend">
        <span><i className="traffic-legend-pages" />Page views</span>
        <span><i className="traffic-legend-visitors" />Visitors</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily page views and visitors line graph">
        {[0, 1, 2, 3].map((line) => {
          const y = inset + ((height - inset * 2) * line) / 3
          return <line key={line} x1={inset} x2={width - inset} y1={y} y2={y} className="traffic-chart-gridline" />
        })}
        <polyline points={pointsFor('page_views')} className="traffic-line-pages" />
        <polyline points={pointsFor('visitors')} className="traffic-line-visitors" />
      </svg>
      <div className="traffic-chart-dates">
        {rows.map((row, index) => labelIndexes.has(index) && (
          <span key={row.date}>{new Date(`${row.date}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
        ))}
      </div>
    </div>
  )
}

function EmptyOrLoading({ loading }: { loading: boolean }) {
  return <p className="traffic-empty">{loading ? 'Loading analytics…' : 'No activity in this period.'}</p>
}

function formatMetric(value: number | undefined, loading: boolean) {
  return loading && value === undefined ? '—' : numberFormat.format(value ?? 0)
}

function capitalize(value: string) {
  return value ? value[0].toUpperCase() + value.slice(1) : 'Unknown'
}

function deviceIcon(device: string) {
  if (device === 'mobile') return <Smartphone size={17} />
  if (device === 'tablet') return <Tablet size={17} />
  if (device === 'desktop') return <Monitor size={17} />
  return <MousePointer2 size={17} />
}
