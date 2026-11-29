/**
 * Plain-English command parser for the Payment Assistant.
 * Deterministic and local: it never leaves the browser and never signs anything.
 * It only turns a sentence into an intent; the UI decides what to show.
 */

import { AmountError, parseAmount } from '@/onchain-money'
import { ARC_CHAIN_ID } from '@/lib/arc'

export type Intent =
  | { type: 'send'; to?: string; amount?: string; amountError?: string; max: boolean; lastRecipient: boolean }
  | { type: 'request'; amount?: string; amountError?: string }
  | { type: 'history'; count: number }
  | { type: 'totals'; direction: 'sent' | 'received' | 'both' }
  | { type: 'balance' }
  | { type: 'fee' }
  | { type: 'faucet' }
  | { type: 'network' }
  | { type: 'help' }
  | { type: 'unknown'; to?: string; amount?: string }

const ADDRESS = /0x[a-fA-F0-9]{40}\b/

/** Finds a USDC amount in a sentence, ignoring any address in it. Validates decimals and size. */
export function extractAmount(text: string): { amount?: string; error?: string } {
  const cleaned = text.replace(new RegExp(ADDRESS, 'g'), ' ')
  const match = /(?:^|[^\w.])\$?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?![\w])/.exec(cleaned)
  if (!match) return {}
  const amount = match[1].replace(/,/g, '').replace(/^\./, '0.')
  try {
    const parsed = parseAmount(ARC_CHAIN_ID, amount)
    if (!parsed.isPositive()) return { error: 'The amount must be greater than zero.' }
    return { amount: parsed.toString() }
  } catch (error) {
    return { error: error instanceof AmountError ? 'USDC supports up to 6 decimal places.' : 'I could not read that amount.' }
  }
}

export const extractAddress = (text: string): string | undefined => ADDRESS.exec(text)?.[0]

export function parseIntent(input: string): Intent {
  const text = input.trim()
  const lower = text.toLowerCase()
  const address = extractAddress(text)
  const { amount, error } = extractAmount(text)

  if (/(how much|total).*(sent|send|spent|received|receive|paid|earned)/.test(lower)) {
    const sent = /(sent|send|spent|paid)/.test(lower)
    const received = /(received|receive|earned)/.test(lower)
    return { type: 'totals', direction: sent && !received ? 'sent' : received && !sent ? 'received' : 'both' }
  }

  if (/\b(send|pay|transfer|give|tip)\b/.test(lower)) {
    return {
      type: 'send',
      to: address,
      amount,
      amountError: error,
      max: /\b(max|all|everything|maximum)\b/.test(lower) && !amount,
      lastRecipient: /\b(last|previous|same)\b.*\b(recipient|person|address|contact)\b|\bsame (person|address)\b|\bagain\b/.test(lower),
    }
  }

  if (/\b(request|invoice|get paid|ask for|payment link|receive|qr)\b/.test(lower)) {
    return { type: 'request', amount, amountError: error }
  }

  if (/\b(history|transactions?|activity|recent|payments?|transfers?)\b/.test(lower)) {
    const count = /\b(?:last|latest|recent|past)\s+(\d{1,2})\b/.exec(lower)
    return { type: 'history', count: count ? Math.min(Math.max(Number(count[1]), 1), 10) : 5 }
  }

  if (/\b(balance|how much (do i have|usdc)|funds|wallet)\b/.test(lower)) return { type: 'balance' }
  if (/\b(fee|fees|gas|cost)\b/.test(lower)) return { type: 'fee' }
  if (/\b(faucet|test usdc|test tokens?|get funds|top up|no usdc)\b/.test(lower)) return { type: 'faucet' }
  if (/\b(network|chain|rpc|testnet|status|contract)\b/.test(lower)) return { type: 'network' }
  if (/\b(help|what can you|how do i|commands?|hi|hello|hey)\b/.test(lower)) return { type: 'help' }

  return { type: 'unknown', to: address, amount }
}
