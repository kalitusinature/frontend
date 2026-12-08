import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('sales document endpoints', () => {
  it('uses the registered plural route for cottage invoice requests', async () => {
    const requestedUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        requestedUrls.push(String(input))
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    await api.salesDocuments('token', 'cottage', { page: 1 })
    await api.createSalesDocument('token', 'cottage', {
      document_type: 'invoice',
      customer_name: '',
      customer_email: '',
      customer_phone: '',
      service: '',
      location: '',
      document_date: '2026-01-01',
      note: '',
      payment_method: 'cash',
      amount_paid_ugx: 0,
      items: [],
    })
    await api.resendCottageInvoiceEmail('token', 42)

    expect(requestedUrls[0]).toContain('/staff/invoices/cottages/?page=1')
    expect(requestedUrls[1]).toContain('/staff/invoices/cottages/')
    expect(requestedUrls[2]).toContain('/staff/invoices/cottages/42/resend-email/')
  })
})

describe('file download requests', () => {
  it('uses a permissive Accept header for DRF file responses', async () => {
    let requestInit: RequestInit | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        requestInit = init
        return new Response('report')
      }),
    )

    await api.downloadPurchasingReport('token', 'overview', {}, 'pdf')

    expect(new Headers(requestInit?.headers).get('Accept')).toBe('*/*')
  })
})

describe('reservation notification endpoints', () => {
  it('loads the unread count and marks reservations as read', async () => {
    const requests: Array<{ url: string; method: string | undefined }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({ url: String(input), method: init?.method })
        return new Response(
          JSON.stringify(init?.method === 'POST' ? { marked_read: 2 } : { count: 2 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    await expect(api.unreadReservations('token')).resolves.toEqual({ count: 2 })
    await expect(api.markReservationsRead('token')).resolves.toEqual({ marked_read: 2 })

    expect(requests[0].url).toContain('/staff/reservations/unread/')
    expect(requests[0].method).toBeUndefined()
    expect(requests[1].url).toContain('/staff/reservations/mark-read/')
    expect(requests[1].method).toBe('POST')
  })
})

describe('offline API responses', () => {
  it('returns the last successful authenticated GET when the network is unavailable', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    const token = 'offline-api-test-token'
    const cachedData = { orders: 3, reservations: 2 }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(cachedData), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })),
    )

    await expect(api.dashboard(token)).resolves.toEqual(cachedData)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network unavailable')))
    await expect(api.dashboard(token)).resolves.toEqual(cachedData)
  })
})

describe('catalog API caching', () => {
  it('uses a fresh category-filtered product cache and refreshes it after two minutes', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    vi.useFakeTimers({ toFake: ['Date'] })
    const token = 'catalog-filter-cache-test-token'
    const requestedUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        requestedUrls.push(String(input))
        return new Response(JSON.stringify([{ id: requestedUrls.length }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    await expect(api.products(token, 42)).resolves.toEqual([{ id: 1 }])
    await expect(api.products(token, 42)).resolves.toEqual([{ id: 1 }])
    expect(requestedUrls).toHaveLength(1)
    expect(requestedUrls[0]).toContain('/staff/products/?category=42')

    vi.setSystemTime(Date.now() + 2 * 60 * 1000 + 1)
    await expect(api.products(token, 42)).resolves.toEqual([{ id: 2 }])
    expect(requestedUrls).toHaveLength(2)
  })

  it('reuses fresh category data and invalidates it after a category change', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    const token = 'catalog-cache-test-token'
    let categoryReads = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          return new Response(JSON.stringify({ id: 9, name: 'Breakfast' }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        categoryReads += 1
        return new Response(JSON.stringify([{ id: categoryReads, name: 'Menu' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    await expect(api.categories(token)).resolves.toEqual([{ id: 1, name: 'Menu' }])
    await expect(api.categories(token)).resolves.toEqual([{ id: 1, name: 'Menu' }])
    expect(categoryReads).toBe(1)

    await api.saveCategory(token, {
      name: 'Breakfast',
      slug: 'breakfast',
      description: '',
      parent: null,
      sort_order: 0,
      is_visible: true,
    })
    await expect(api.categories(token)).resolves.toEqual([{ id: 2, name: 'Menu' }])
    expect(categoryReads).toBe(2)
  })
})
