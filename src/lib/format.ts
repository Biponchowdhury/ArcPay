import { formatUsdc, type Amount } from '@/onchain-money'

export const shortAddress = (value: string, head = 6, tail = 4) =>
  value.length > head + tail + 2 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value

export const shortHash = (value: string) => shortAddress(value, 8, 6)

/** Formats a raw 6-decimal USDC amount: grouped integer part, at least 2 decimals, trailing zeros trimmed. */
export function displayUsdc(raw: bigint): string {
  const [whole, fraction = ''] = formatUsdc(raw).split('.')
  const decimals = fraction.replace(/0+$/, '').padEnd(2, '0')
  return `${BigInt(whole).toLocaleString('en-US')}.${decimals}`
}

const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

export function relativeTime(timestampMs: number, now = Date.now()): string {
  const seconds = Math.round((timestampMs - now) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'just now'
  if (abs < 3600) return RELATIVE.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return RELATIVE.format(Math.round(seconds / 3600), 'hour')
  if (abs < 86400 * 30) return RELATIVE.format(Math.round(seconds / 86400), 'day')
  return new Date(timestampMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export const fullDate = (timestampMs: number) =>
  new Date(timestampMs).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })

/** Formats a fee Amount (any decimals): up to 6 decimals, trailing zeros trimmed, at least 4 shown. */
export function formatFee(amount: Amount): string {
  const [whole, fraction = ''] = amount.toFixed(6).split('.')
  return `${whole}.${fraction.replace(/0+$/, '').padEnd(4, '0')}`
}
