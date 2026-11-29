/**
 * Cross-chain USDC bridge (CCTP via Circle App Kit), testnets only.
 * One side is always Arc Testnet. Chain facts (IDs, USDC, RPC, explorer) come from the verified
 * registry in `@/onchain-facts`, never typed from memory.
 */

import { createPublicClient, defineChain, erc20Abi, http, toHex, type Address, type EIP1193Provider, type PublicClient } from 'viem'
import { getChain, getUsdc } from '@/onchain-facts'
import { ARC_CHAIN_ID, ARC_RPC_URL, EXPLORER_URL, USDC_ADDRESS } from '@/lib/arc'

/** Chain identifiers the bridge SDK accepts. */
export type SdkChain = 'Arc_Testnet' | 'Base_Sepolia' | 'Ethereum_Sepolia' | 'Arbitrum_Sepolia' | 'Optimism_Sepolia' | 'Avalanche_Fuji'

export const BRIDGE_PEERS = [
  { name: 'Base_Sepolia', sdk: 'Base_Sepolia', chainId: 84532 },
  { name: 'Ethereum_Sepolia', sdk: 'Ethereum_Sepolia', chainId: 11155111 },
  { name: 'Arbitrum_Sepolia', sdk: 'Arbitrum_Sepolia', chainId: 421614 },
  { name: 'OP_Sepolia', sdk: 'Optimism_Sepolia', chainId: 11155420 },
  { name: 'Avalanche_Fuji', sdk: 'Avalanche_Fuji', chainId: 43113 },
] as const satisfies readonly { name: string; sdk: SdkChain; chainId: number }[]

export type PeerName = (typeof BRIDGE_PEERS)[number]['name']
export type Direction = 'toArc' | 'fromArc'
export type BridgeSpeed = 'FAST' | 'SLOW'

export interface BridgeChainInfo {
  /** SDK chain identifier. */
  sdk: SdkChain
  label: string
  chainId: number
  usdc: Address
  rpcUrl: string
  explorer: string
  nativeSymbol: string
  nativeDecimals: number
}

export const ARC_BRIDGE_CHAIN: BridgeChainInfo = {
  sdk: 'Arc_Testnet',
  label: 'Arc Testnet',
  chainId: ARC_CHAIN_ID,
  usdc: USDC_ADDRESS,
  rpcUrl: ARC_RPC_URL,
  explorer: EXPLORER_URL,
  nativeSymbol: 'USDC',
  nativeDecimals: 18,
}

/** Peer chains that exist in the verified registry with a USDC contract. */
export const PEER_CHAINS: (BridgeChainInfo & { key: PeerName })[] = BRIDGE_PEERS.flatMap((peer) => {
  const chain = getChain(peer.chainId)
  const usdc = getUsdc(peer.chainId)
  if (!chain || !usdc || !chain.isTestnet) return []
  return [{
    key: peer.name,
    sdk: peer.sdk,
    label: chain.name,
    chainId: chain.chainId,
    usdc: usdc.address as Address,
    rpcUrl: chain.rpcUrls[0],
    explorer: chain.explorerBase,
    nativeSymbol: chain.nativeCurrency.symbol,
    nativeDecimals: chain.nativeCurrency.decimals,
  }]
})

const clients = new Map<number, PublicClient>()

/** A read-only client for a bridge chain. Used for balances only; it never signs. */
export function bridgeClient(chain: BridgeChainInfo): PublicClient {
  const existing = clients.get(chain.chainId)
  if (existing) return existing
  const definition = defineChain({
    id: chain.chainId,
    name: chain.label,
    nativeCurrency: { name: chain.nativeSymbol, symbol: chain.nativeSymbol, decimals: chain.nativeDecimals },
    rpcUrls: { default: { http: [chain.rpcUrl] } },
  })
  const client = createPublicClient({ chain: definition, transport: http(chain.rpcUrl) })
  clients.set(chain.chainId, client)
  return client
}

export async function readUsdcBalance(chain: BridgeChainInfo, owner: Address): Promise<bigint> {
  return bridgeClient(chain).readContract({ address: chain.usdc, abi: erc20Abi, functionName: 'balanceOf', args: [owner] })
}

/** Asks the wallet to switch networks, offering to add the chain first if the wallet does not know it. */
export async function switchWalletChain(provider: EIP1193Provider, chain: BridgeChainInfo): Promise<void> {
  const chainId = toHex(chain.chainId)
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] })
  } catch (error) {
    const code = (error as { code?: number } | null)?.code
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (code !== 4902 && !message.includes('unrecognized') && !message.includes('not been added')) throw error
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [{
        chainId,
        chainName: chain.label,
        nativeCurrency: { name: chain.nativeSymbol, symbol: chain.nativeSymbol, decimals: chain.nativeDecimals },
        rpcUrls: [chain.rpcUrl],
        blockExplorerUrls: [chain.explorer],
      }],
    })
  }
}

export function describeBridgeError(error: unknown): string {
  const text = (error instanceof Error ? `${error.name} ${error.message}` : String(error)).toLowerCase()
  if (text.includes('user rejected') || text.includes('user denied') || text.includes('cancel') || text.includes('4001')) return 'You cancelled the request in your wallet. No bridge was started or it stopped before the burn.'
  if (text.includes('insufficient') || text.includes('exceeds balance')) return 'Not enough balance for the amount plus gas on the source network.'
  if (text.includes('rate') && text.includes('limit')) return 'The bridge service is rate limited right now. Wait a moment and try again.'
  if (text.includes('unsupported') || text.includes('route')) return 'This route is not supported right now.'
  if (text.includes('network') || text.includes('timeout') || text.includes('fetch') || text.includes('rpc') || text.includes('http request')) return 'Network or RPC issue. Check your connection and try again.'
  return 'The bridge did not complete. Check the steps below before trying again.'
}
