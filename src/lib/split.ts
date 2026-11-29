/**
 * Payment splitter maths. All values are raw 6-decimal USDC (bigint), so the parts always
 * add up to the total exactly: leftover units from rounding go to the first (or largest) row.
 */

import { ARC_CHAIN_ID } from '@/lib/arc'
import { AmountError, parseAmount } from '@/onchain-money'

export type SplitMode = 'equal' | 'percent' | 'fixed'

export const MAX_RECIPIENTS = 10
export const MIN_RECIPIENTS = 2

export interface SplitRow {
  id: string
  address: string
  /** Percent (percent mode) or USDC amount (fixed mode). Unused in equal mode. */
  value: string
}

export interface SplitResult {
  /** Raw USDC per row, or undefined where it cannot be computed yet. */
  amounts: (bigint | undefined)[]
  total?: bigint
  /** Row-level problems with the value column, by row index. */
  rowErrors: Record<number, string>
  /** Problem with the whole split (total missing, percentages not 100, and so on). */
  error?: string
}

const safeParse = (value: string): bigint | undefined => {
  try {
    return parseAmount(ARC_CHAIN_ID, value || '0').raw
  } catch (error) {
    if (error instanceof AmountError) return undefined
    throw error
  }
}

/** "12.5" to 1250 basis points (0.01% steps), without floating point. */
export function percentToBp(value: string): number | undefined {
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(value)) return undefined
  const [whole, fraction = ''] = value.split('.')
  const bp = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return bp <= 10_000 ? bp : undefined
}

export function computeSplit(mode: SplitMode, totalInput: string, rows: SplitRow[]): SplitResult {
  const rowErrors: Record<number, string> = {}
  const empty: SplitResult = { amounts: rows.map(() => undefined), rowErrors }

  if (mode === 'fixed') {
    let sum = 0n
    const amounts = rows.map((row, index) => {
      const raw = row.value ? safeParse(row.value) : undefined
      if (raw === undefined) {
        if (row.value) rowErrors[index] = 'Enter a valid amount with up to 6 decimals.'
        return undefined
      }
      if (raw <= 0n) {
        rowErrors[index] = 'Amount must be greater than zero.'
        return undefined
      }
      sum += raw
      return raw
    })
    const complete = amounts.every((a) => a !== undefined)
    return { amounts, rowErrors, total: complete ? sum : undefined, error: complete ? undefined : 'Enter an amount for every recipient.' }
  }

  const total = totalInput ? safeParse(totalInput) : undefined
  if (total === undefined || total <= 0n) {
    return { ...empty, error: totalInput ? 'Enter a valid total greater than zero.' : 'Enter the total amount to split.' }
  }

  if (mode === 'equal') {
    const count = BigInt(rows.length)
    const base = total / count
    const remainder = Number(total % count)
    const amounts = rows.map((_, index) => base + (index < remainder ? 1n : 0n))
    if (base === 0n) return { ...empty, total, error: 'The total is too small to split between this many people.' }
    return { amounts, rowErrors, total }
  }

  // percent
  const bps = rows.map((row, index) => {
    const bp = percentToBp(row.value)
    if (bp === undefined || bp <= 0) {
      if (row.value) rowErrors[index] = 'Use a percentage up to 100 with at most 2 decimals.'
      return undefined
    }
    return bp
  })
  if (bps.some((bp) => bp === undefined)) return { ...empty, total, error: 'Enter a percentage for every recipient.' }
  const sumBp = (bps as number[]).reduce((a, b) => a + b, 0)
  if (sumBp !== 10_000) {
    return { ...empty, total, error: `Percentages must add up to 100%. They add up to ${(sumBp / 100).toFixed(2)}%.` }
  }
  const amounts = (bps as number[]).map((bp) => (total * BigInt(bp)) / 10_000n)
  const leftover = total - amounts.reduce((a, b) => a + b, 0n)
  if (leftover > 0n) {
    const largest = (bps as number[]).indexOf(Math.max(...(bps as number[])))
    amounts[largest] += leftover
  }
  if (amounts.some((a) => a <= 0n)) return { ...empty, total, error: 'A share is too small to send. Increase the total or the percentage.' }
  return { amounts, rowErrors, total }
}
