/**
 * Wallet insights computed from real USDC transfers (confirmed only). Amounts are raw 6-decimal
 * bigints. Days are the user's local calendar days.
 */

import type { HistoryItem } from '@/hooks/useHistory'

export type InsightRange = 7 | 30 | 'all'

export interface DayBucket {
  start: number
  sent: bigint
  received: bigint
}

export interface Counterparty {
  address: string
  sent: bigint
  received: bigint
  count: number
}

export interface Totals {
  sent: bigint
  received: bigint
  sentCount: number
  receivedCount: number
}

export interface Insights {
  current: Totals
  /** The period before this one (same length). Undefined for "all" or when history does not reach back that far. */
  previous?: Totals
  net: bigint
  average: bigint
  largestSent: bigint
  largestReceived: bigint
  days: DayBucket[]
  counterparties: Counterparty[]
  failedCount: number
}

const CHART_DAYS = 30

export const dayStart = (timestamp: number, daysAgo = 0) => {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - daysAgo)
  return date.getTime()
}

const emptyTotals = (): Totals => ({ sent: 0n, received: 0n, sentCount: 0, receivedCount: 0 })

function addTo(totals: Totals, item: HistoryItem) {
  if (item.direction === 'sent') {
    totals.sent += item.amount
    totals.sentCount += 1
  } else if (item.direction === 'received') {
    totals.received += item.amount
    totals.receivedCount += 1
  }
}

/** `coversPrevious` says whether the loaded history reaches back past the start of the previous period. */
export function computeInsights(items: HistoryItem[], now: number, range: InsightRange, coversPrevious: boolean): Insights {
  const confirmed = items.filter((item) => item.status === 'confirmed' && item.direction !== 'self')
  const failedCount = items.filter((item) => item.status === 'failed').length

  const rangeStart = range === 'all' ? 0 : dayStart(now, range - 1)
  const previousStart = range === 'all' ? 0 : dayStart(now, range * 2 - 1)

  const current = emptyTotals()
  const previous = emptyTotals()
  let largestSent = 0n
  let largestReceived = 0n
  const byCounterparty = new Map<string, Counterparty>()

  for (const item of confirmed) {
    if (item.timestamp >= rangeStart) {
      addTo(current, item)
      if (item.direction === 'sent' && item.amount > largestSent) largestSent = item.amount
      if (item.direction === 'received' && item.amount > largestReceived) largestReceived = item.amount
      const key = item.counterparty.toLowerCase()
      const entry = byCounterparty.get(key) ?? { address: item.counterparty, sent: 0n, received: 0n, count: 0 }
      if (item.direction === 'sent') entry.sent += item.amount
      else entry.received += item.amount
      entry.count += 1
      byCounterparty.set(key, entry)
    } else if (range !== 'all' && item.timestamp >= previousStart) {
      addTo(previous, item)
    }
  }

  const days: DayBucket[] = Array.from({ length: CHART_DAYS }, (_, index) => ({
    start: dayStart(now, CHART_DAYS - 1 - index),
    sent: 0n,
    received: 0n,
  }))
  const bucketByStart = new Map(days.map((day) => [day.start, day]))
  for (const item of confirmed) {
    const bucket = bucketByStart.get(dayStart(item.timestamp))
    if (!bucket) continue
    if (item.direction === 'sent') bucket.sent += item.amount
    else bucket.received += item.amount
  }

  const count = current.sentCount + current.receivedCount
  const volume = current.sent + current.received

  return {
    current,
    previous: range !== 'all' && coversPrevious ? previous : undefined,
    net: current.received - current.sent,
    average: count ? volume / BigInt(count) : 0n,
    largestSent,
    largestReceived,
    days,
    counterparties: [...byCounterparty.values()]
      .sort((a, b) => {
        const diff = b.sent + b.received - (a.sent + a.received)
        return diff > 0n ? 1 : diff < 0n ? -1 : 0
      })
      .slice(0, 5),
    failedCount,
  }
}

/** Percent change from `before` to `after`, rounded. Undefined when there is no baseline. */
export function percentChange(after: bigint, before: bigint): number | undefined {
  if (before === 0n) return undefined
  return Math.round((Number(after - before) / Number(before)) * 100)
}
