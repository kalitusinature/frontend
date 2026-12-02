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
