/**
 * Merchant invoices.
 *
 * There is no backend and no custom contract. Each invoice gets a small unique "reference
 * code" added to the price (at most 0.000999 USDC), so the exact amount identifies the invoice.
 * A payment counts as paid only when a confirmed incoming USDC transfer for that exact
 * amount is found onchain after the invoice was created. Invoices live in this browser only.
 */

import { isAddress } from 'viem'
import { ARC_CHAIN_ID } from '@/lib/arc'
import { Amount, parseAmount } from '@/onchain-money'
import type { HistoryItem } from '@/hooks/useHistory'

export interface Invoice {
  id: string
  /** What the customer sees, up to 80 characters. */
  memo: string
  /** Price entered by the merchant, decimal USDC (up to 3 decimals). */
  base: string
  /** Exact amount the customer must pay (base + reference code), decimal USDC with 6 decimals max. */
  total: string
  createdAt: number
  expiresAt?: number
  cancelled?: boolean
  paid?: { hash: string; from: string; at: number; late: boolean }
}

export type InvoiceStatus = 'pending' | 'paid' | 'expired' | 'cancelled'

export const MAX_INVOICES = 200
export const MEMO_MAX = 80
export const NAME_MAX = 30

export const EXPIRY_OPTIONS = [
  { value: 'none', label: 'No expiry', ms: 0 },
  { value: '1h', label: '1 hour', ms: 3_600_000 },
  { value: '24h', label: '24 hours', ms: 86_400_000 },
  { value: '7d', label: '7 days', ms: 7 * 86_400_000 },
] as const

export type ExpiryValue = (typeof EXPIRY_OPTIONS)[number]['value']

export function invoiceStatus(invoice: Invoice, now: number): InvoiceStatus {
  if (invoice.paid) return 'paid'
  if (invoice.cancelled) return 'cancelled'
  if (invoice.expiresAt !== undefined && invoice.expiresAt <= now) return 'expired'
  return 'pending'
}

export const totalRaw = (invoice: Invoice) => parseAmount(ARC_CHAIN_ID, invoice.total).raw

/** Strips control characters and trims, so memos are safe to show and to put in a link. */
export function cleanText(value: string, max: number): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Adds a random 1..999 micro-USDC reference code that no other open invoice already uses. */
export function withReferenceCode(base: string, open: Invoice[]): string | undefined {
  const baseRaw = parseAmount(ARC_CHAIN_ID, base).raw
  const taken = new Set(open.map((invoice) => totalRaw(invoice)))
  const random = new Uint32Array(1)
  for (let attempt = 0; attempt < 40; attempt++) {
    crypto.getRandomValues(random)
    const total = baseRaw + BigInt((random[0] % 999) + 1)
    if (!taken.has(total)) return Amount.fromRaw(total, 6).toString()
  }
  return undefined
}

/** Pairs open invoices with confirmed incoming transfers of the exact same amount. */
export function matchInvoices(invoices: Invoice[], transfers: HistoryItem[]): Map<string, HistoryItem> {
  const matches = new Map<string, HistoryItem>()
  const used = new Set<string>()
  const incoming = transfers
    .filter((t) => t.direction === 'received' && t.status === 'confirmed')
    .sort((a, b) => a.timestamp - b.timestamp)
  const open = invoices.filter((i) => !i.paid && !i.cancelled).sort((a, b) => a.createdAt - b.createdAt)

  for (const invoice of open) {
    const raw = totalRaw(invoice)
    // Block timestamps and the local clock can differ slightly, so allow two minutes of skew.
    const found = incoming.find((t) => !used.has(t.key) && t.amount === raw && t.timestamp >= invoice.createdAt - 120_000)
    if (found) {
      used.add(found.key)
      matches.set(invoice.id, found)
    }
  }
  return matches
}

const key = (kind: 'invoices' | 'merchant', address: string) => `arcpay:${kind}:v1:${ARC_CHAIN_ID}:${address.toLowerCase()}`

function isInvoice(value: unknown): value is Invoice {
  if (!value || typeof value !== 'object') return false
  const i = value as Record<string, unknown>
  const decimal = (v: unknown) => typeof v === 'string' && /^\d+(\.\d{1,6})?$/.test(v)
  return typeof i.id === 'string' && typeof i.memo === 'string' && decimal(i.base) && decimal(i.total) && typeof i.createdAt === 'number'
}

export function loadInvoices(address: string | undefined): Invoice[] {
  if (!address) return []
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key('invoices', address)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isInvoice) : []
  } catch {
    return []
  }
}

export function saveInvoices(address: string | undefined, invoices: Invoice[]): void {
  if (!address) return
  try {
    localStorage.setItem(key('invoices', address), JSON.stringify(invoices))
  } catch {
    /* storage unavailable: invoices stay in memory for this session */
  }
}

export function loadBusinessName(address: string | undefined): string {
  if (!address) return ''
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key('merchant', address)) ?? '{}')
    const name = (parsed as { name?: unknown }).name
    return typeof name === 'string' ? cleanText(name, NAME_MAX) : ''
  } catch {
    return ''
  }
}

export function saveBusinessName(address: string | undefined, name: string): void {
  if (!address) return
  try {
    localStorage.setItem(key('merchant', address), JSON.stringify({ name }))
  } catch {
    /* ignore */
  }
}

export interface CheckoutParams {
  to: string
  amount?: string
  inv?: string
  memo?: string
  biz?: string
  exp?: number
  /** Fixed amount: the payer cannot change the recipient or amount. Only honoured when an amount is set. */
  lock?: boolean
}

/** Builds the customer checkout link. All fields are public and none is a secret. */
export function buildCheckoutLink(base: string, params: CheckoutParams): string {
  const query = new URLSearchParams({ to: params.to })
  if (params.amount) query.set('amount', params.amount)
  if (params.inv) query.set('inv', params.inv)
  if (params.memo) query.set('memo', params.memo)
  if (params.biz) query.set('biz', params.biz)
  if (params.exp) query.set('exp', String(params.exp))
  if (params.lock && params.amount) query.set('lock', '1')
  return `${base}/?${query.toString()}`
}

/** Reads and sanitises checkout details from a link. Returns undefined unless `to` is a valid address. */
export function readCheckoutParams(search: string): CheckoutParams | undefined {
  const query = new URLSearchParams(search)
  const to = query.get('to')
  if (!to || !isAddress(to)) return undefined
  const amount = query.get('amount')
  const exp = Number(query.get('exp'))
  const inv = query.get('inv')
  return {
    to,
    amount: amount && /^\d*\.?\d{0,6}$/.test(amount) && Number(amount) > 0 ? amount : undefined,
    inv: inv && /^[a-z0-9]{4,16}$/i.test(inv) ? inv : undefined,
    memo: cleanText(query.get('memo') ?? '', MEMO_MAX) || undefined,
    biz: cleanText(query.get('biz') ?? '', NAME_MAX) || undefined,
    exp: Number.isFinite(exp) && exp > 0 ? exp : undefined,
    lock: query.get('lock') === '1' && Boolean(amount) ? true : undefined,
  }
}

const csvCell = (value: string) => {
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

export function invoicesToCsv(invoices: Invoice[], now: number): string {
  const header = ['Invoice', 'Description', 'Price (USDC)', 'Amount due (USDC)', 'Status', 'Created', 'Paid at', 'Payer', 'Transaction']
  const rows = invoices.map((invoice) => [
    invoice.id,
    invoice.memo,
    invoice.base,
    invoice.total,
    invoiceStatus(invoice, now) + (invoice.paid?.late ? ' (late)' : ''),
    new Date(invoice.createdAt).toISOString(),
    invoice.paid ? new Date(invoice.paid.at).toISOString() : '',
    invoice.paid?.from ?? '',
    invoice.paid?.hash ?? '',
  ])
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')
}
