import type { ReservationStatus, SystemConfiguration } from './types'

type FormattingPreferences = Pick<
  SystemConfiguration,
  'date_format' | 'default_currency' | 'number_locale' | 'time_format' | 'time_zone'
>

const defaultFormattingPreferences: FormattingPreferences = {
  date_format: 'DMY',
  default_currency: 'UGX',
  number_locale: 'en-UG',
  time_format: '24h',
  time_zone: 'Africa/Kampala',
}

let formattingPreferences = defaultFormattingPreferences

export function configureSystemPreferences(
  preferences: FormattingPreferences | null,
): void {
  formattingPreferences = preferences ?? defaultFormattingPreferences
}

function dateParts(value: string): { date: Date; dateOnly: boolean } {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  if (!dateOnly) return { date: new Date(value), dateOnly }
  const [year, month, day] = value.split('-').map(Number)
  return { date: new Date(Date.UTC(year, month - 1, day)), dateOnly }
}

export const reservationStatusLabels: Record<ReservationStatus, string> = {
  pending: 'Pending Review',
  confirmed: 'Confirmed',
  declined: 'Rejected',
  cancelled: 'Cancelled',
  checked_in: 'Checked In',
  completed: 'Checked Out',
}

export function formatUGX(value: number): string {
  return new Intl.NumberFormat(formattingPreferences.number_locale, {
    style: 'currency',
    currency: formattingPreferences.default_currency,
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatDate(value: string): string {
  const { date, dateOnly } = dateParts(value)
  const formattedParts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: dateOnly ? 'UTC' : formattingPreferences.time_zone,
  }).formatToParts(date)
  const values = Object.fromEntries(
    formattedParts
      .filter((part) => part.type === 'day' || part.type === 'month' || part.type === 'year')
      .map((part) => [part.type, part.value]),
  )
  if (formattingPreferences.date_format === 'YMD') {
    return `${values.year}-${values.month}-${values.day}`
  }
  if (formattingPreferences.date_format === 'MDY') {
    return `${values.month}/${values.day}/${values.year}`
  }
  return `${values.day}/${values.month}/${values.year}`
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat(formattingPreferences.number_locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: formattingPreferences.time_zone,
    hour12: formattingPreferences.time_format === '12h',
  }).format(new Date(value))
}

export function formatTodayLabel(
  preferences: FormattingPreferences = formattingPreferences,
): string {
  return new Intl.DateTimeFormat(preferences.number_locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: preferences.time_zone,
  }).format(new Date())
}
