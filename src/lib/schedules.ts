/**
 * Recurring payment schedules.
 *
 * Schedules are stored only in this browser (localStorage), per wallet address. Nothing is
 * sent automatically: when a payment is due the app reminds you, and you review and
 * confirm each transfer in your wallet like any other payment.
 */

import { isAddress, type Address } from 'viem'
import { ARC_CHAIN_ID } from '@/lib/arc'

export type Frequency = 'daily' | 'weekly' | 'biweekly' | 'monthly'

export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' },
]

export const frequencyLabel = (value: Frequency) => FREQUENCIES.find((f) => f.value === value)?.label ?? value

export interface Schedule {
  id: string
  to: Address
  /** Decimal USDC string, e.g. "12.5". */
  amount: string
  frequency: Frequency
  label?: string
  /** Day of month of the first payment, used so monthly schedules do not drift after short months. */
  anchorDay: number
  /** Timestamp (ms) when the next payment is due. */
  nextDue: number
  paused: boolean
  paidCount: number
  lastPaidAt?: number
  lastTxHash?: string
  createdAt: number
}

const DAY = 86_400_000

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

/** Adds one period to a timestamp, keeping the local time of day. */
export function addPeriod(timestamp: number, frequency: Frequency, anchorDay: number): number {
  const date = new Date(timestamp)
  if (frequency === 'monthly') {
    const year = date.getFullYear() + (date.getMonth() === 11 ? 1 : 0)
    const month = (date.getMonth() + 1) % 12
    date.setFullYear(year, month, Math.min(anchorDay, daysInMonth(year, month)))
    return date.getTime()
  }
  const days = frequency === 'daily' ? 1 : frequency === 'weekly' ? 7 : 14
  date.setDate(date.getDate() + days)
  return date.getTime()
}

/** The first due date strictly after `now`, stepping from `from`. Missed periods are skipped, not caught up. */
export function nextFutureDue(from: number, frequency: Frequency, anchorDay: number, now: number): number {
  let next = addPeriod(from, frequency, anchorDay)
  let guard = 0
  while (next <= now && guard++ < 5000) next = addPeriod(next, frequency, anchorDay)
  return next
}

export const startOfLocalDay = (timestamp: number) => {
  const d = new Date(timestamp)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export const isDue = (schedule: Schedule, now: number) => !schedule.paused && schedule.nextDue <= now

export const dueInDays = (schedule: Schedule, now: number) => Math.ceil((schedule.nextDue - now) / DAY)

const storageKey = (address: string) => `arcpay:schedules:v1:${ARC_CHAIN_ID}:${address.toLowerCase()}`

function isSchedule(value: unknown): value is Schedule {
  if (!value || typeof value !== 'object') return false
  const s = value as Record<string, unknown>
  return (
    typeof s.id === 'string' &&
    typeof s.to === 'string' && isAddress(s.to) &&
    typeof s.amount === 'string' && /^\d+(\.\d{1,6})?$/.test(s.amount) &&
    FREQUENCIES.some((f) => f.value === s.frequency) &&
    typeof s.anchorDay === 'number' &&
    typeof s.nextDue === 'number' &&
    typeof s.paused === 'boolean' &&
    typeof s.paidCount === 'number' &&
    typeof s.createdAt === 'number'
  )
}

export function loadSchedules(address: string | undefined): Schedule[] {
  if (!address) return []
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(address)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isSchedule) : []
  } catch {
    return []
  }
}

export function saveSchedules(address: string | undefined, schedules: Schedule[]): void {
  if (!address) return
  try {
    localStorage.setItem(storageKey(address), JSON.stringify(schedules))
  } catch {
    /* storage unavailable or full: schedules stay in memory for this session */
  }
}
