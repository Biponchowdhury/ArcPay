/**
 * Swap configuration for Arc Testnet (USDC and EURC) using Circle App Kit.
 * The kit is loaded on demand so it never slows the first page load. Swaps run keyless in the
 * browser with the connected wallet as signer; no API key or private key is involved.
 */

import { isAddress, type Address } from 'viem'

export const SWAP_CHAIN = 'Arc_Testnet' as const
export const SWAP_TOKENS = ['USDC', 'EURC'] as const
export type SwapToken = (typeof SWAP_TOKENS)[number]

/** EURC contract on Arc Testnet, configured in .env (VITE_ARC_EURC_ADDRESS) and verified onchain before use. */
const configuredEurc = import.meta.env.VITE_ARC_EURC_ADDRESS as string | undefined
export const EURC_ADDRESS: Address | undefined = configuredEurc && isAddress(configuredEurc) ? configuredEurc : undefined

export const SLIPPAGE_OPTIONS = [
  { bps: 50, label: '0.5%' },
  { bps: 100, label: '1%' },
  { bps: 300, label: '3%' },
] as const

export const DEFAULT_SLIPPAGE_BPS = 100

/** Kept back from a USDC "Max" swap because network fees on Arc are paid in USDC. */
export const GAS_RESERVE_USDC = '0.1'

export const otherToken = (token: SwapToken): SwapToken => (token === 'USDC' ? 'EURC' : 'USDC')

type Provider = Parameters<typeof import('@circle-fin/adapter-viem-v2').createViemAdapterFromProvider>[0]['provider']

export async function createSwapContext(provider: Provider) {
  const [{ AppKit }, { createViemAdapterFromProvider }] = await Promise.all([
    import('@circle-fin/app-kit'),
    import('@circle-fin/adapter-viem-v2'),
  ])
  const adapter = await createViemAdapterFromProvider({ provider })
  return { kit: new AppKit(), adapter }
}

export type SwapContext = Awaited<ReturnType<typeof createSwapContext>>

/** Short, user-facing text for quote and swap failures. */
export function describeSwapError(error: unknown): string {
  const text = (error instanceof Error ? `${error.name} ${error.message}` : String(error)).toLowerCase()
  if (text.includes('user rejected') || text.includes('user denied') || text.includes('cancel')) return 'You cancelled the request in your wallet. Nothing was swapped.'
  if (text.includes('rate') && text.includes('limit')) return 'The swap service is rate limited right now. Wait a moment and try again.'
  if (text.includes('route') || text.includes('liquidity') || text.includes('unsupported')) return 'No swap route is available for this pair or amount right now. Try a different amount.'
  if (text.includes('insufficient') || text.includes('balance')) return 'Insufficient balance for this swap plus network fees.'
  if (text.includes('slippage') || text.includes('stop limit') || text.includes('min')) return 'The price moved more than your slippage setting. Increase slippage or try again.'
  if (text.includes('network') || text.includes('timeout') || text.includes('fetch') || text.includes('rpc')) return 'Network or RPC issue. Check your connection and try again.'
  return 'The swap could not be completed. Please try again.'
}
