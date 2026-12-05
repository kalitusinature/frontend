import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => {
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

    expect(requestedUrls[0]).toContain('/staff/invoices/cottages/?page=1')
    expect(requestedUrls[1]).toContain('/staff/invoices/cottages/')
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
