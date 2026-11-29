/**
 * Smart payment links: one link that carries the amount, an optional note and expiry, and can
 * lock the amount. It also builds a wallet-scannable ERC-681 request and share links.
 * Everything in a link is public. Never put a secret in one.
 */

import type { Address } from 'viem'
import { ARC_CHAIN_ID, USDC_ADDRESS } from '@/lib/arc'

export const LINK_EXPIRY = [
  { value: 'none', label: 'No expiry', ms: 0 },
  { value: '1h', label: '1 hour', ms: 3_600_000 },
  { value: '24h', label: '24 hours', ms: 86_400_000 },
  { value: '7d', label: '7 days', ms: 7 * 86_400_000 },
] as const

export type LinkExpiry = (typeof LINK_EXPIRY)[number]['value']

/**
 * ERC-681 request for a USDC transfer on Arc Testnet. Wallets that support payment-request QR
 * codes open a prefilled transfer; the payer still confirms it in their wallet.
 */
export function buildWalletUri(to: Address, amountRaw?: bigint): string {
  const query = new URLSearchParams({ address: to })
  if (amountRaw && amountRaw > 0n) query.set('uint256', amountRaw.toString())
  return `ethereum:${USDC_ADDRESS}@${ARC_CHAIN_ID}/transfer?${query.toString()}`
}

export interface ShareTarget {
  id: 'whatsapp' | 'telegram' | 'email'
  label: string
  href: string
}

export function shareTargets(link: string, text: string): ShareTarget[] {
  const message = `${text} ${link}`
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(message)}` },
    { id: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` },
    { id: 'email', label: 'Email', href: `mailto:?subject=${encodeURIComponent('Payment request')}&body=${encodeURIComponent(message)}` },
  ]
}

/** Opens the same page inside the MetaMask mobile app browser. */
export const metaMaskDeepLink = (pageUrl: string) => `https://metamask.app.link/dapp/${pageUrl.replace(/^https?:\/\//, '')}`
