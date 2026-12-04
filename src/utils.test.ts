import { afterEach, describe, expect, it } from 'vitest'
import {
  configureSystemPreferences,
  formatDate,
  formatDateTime,
  formatTime,
  todayDateInput,
} from './utils'

afterEach(() => {
  configureSystemPreferences(null)
})

describe('system formatting preferences', () => {
  it('formats calendar dates with the selected date order', () => {
    configureSystemPreferences({
      date_format: 'MDY',
      default_currency: 'UGX',
      number_locale: 'en-UG',
      time_format: '24h',
      time_zone: 'Africa/Kampala',
    })

    expect(formatDate('2026-03-08')).toBe('03/08/2026')
  })

  it('applies the selected time zone and hour cycle to timestamps', () => {
    configureSystemPreferences({
      date_format: 'DMY',
      default_currency: 'UGX',
      number_locale: 'en-UG',
      time_format: '12h',
      time_zone: 'Africa/Kampala',
    })

    expect(formatDateTime('2026-06-10T00:00:00Z')).toContain('03:00')
  })

  it('formats attendance clock times without shifting the Kampala time', () => {
    configureSystemPreferences({
      date_format: 'DMY',
      default_currency: 'UGX',
      number_locale: 'en-UG',
      time_format: '24h',
      time_zone: 'Africa/Kampala',
    })

    expect(formatTime('10:30:00')).toContain('10:30')
    expect(todayDateInput('Africa/Kampala')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
