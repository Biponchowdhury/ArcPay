/**
 * Arc Testnet runtime configuration.
 *
 * Defaults come from the verified registry in `@/onchain-facts`. Each value can be
 * overridden with a VITE_ environment variable (public values only, never secrets).
 * The USDC contract is additionally checked against the official address before any
 * transfer is enabled.
 */

import { defineChain, isAddress, isAddressEqual, type Address } from 'viem'
import { arcTestnet } from 'viem/chains'
import { requireChain, getUsdc } from '@/onchain-facts'

export const ARC_CHAIN_ID = 5042002 as const

const chainFact = requireChain(ARC_CHAIN_ID)
const usdcFact = getUsdc(ARC_CHAIN_ID)
if (!usdcFact) throw new Error('Arc Testnet USDC is missing from the onchain facts registry')

function httpsUrl(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback
  try {
    const url = new URL(value.trim())
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return fallback
    return url.toString().replace(/\/+$/, '')
  } catch {
    return fallback
  }
}

export const ARC_RPC_URL = httpsUrl(import.meta.env.VITE_ARC_RPC_URL, chainFact.rpcUrls[0])
export const EXPLORER_URL = httpsUrl(import.meta.env.VITE_ARC_EXPLORER_URL, chainFact.explorerBase)
export const EXPLORER_API_URL = httpsUrl(import.meta.env.VITE_ARC_EXPLORER_API_URL, `${EXPLORER_URL}/api/v2`)

export const OFFICIAL_USDC_ADDRESS = usdcFact.address as Address
const configuredUsdc = import.meta.env.VITE_ARC_USDC_ADDRESS as string | undefined
export const USDC_ADDRESS = (
  configuredUsdc && isAddress(configuredUsdc) ? configuredUsdc : OFFICIAL_USDC_ADDRESS
)
export const USDC_DECIMALS_EXPECTED = usdcFact.decimals

/** True only when the configured USDC contract is the official Arc Testnet one. */
export const USDC_ADDRESS_MATCHES_OFFICIAL = isAddressEqual(USDC_ADDRESS, OFFICIAL_USDC_ADDRESS)

export const FAUCET_URL = 'https://faucet.circle.com'

export const arcChain = defineChain({
  ...arcTestnet,
  rpcUrls: { default: { http: [ARC_RPC_URL] } },
  blockExplorers: { default: { name: 'Arc Explorer', url: EXPLORER_URL } },
})

export const txUrl = (hash: string) => `${EXPLORER_URL}/tx/${hash}`
export const addressUrl = (address: string) => `${EXPLORER_URL}/address/${address}`
