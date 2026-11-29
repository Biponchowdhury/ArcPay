import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAccount, usePublicClient, useSwitchChain } from 'wagmi'
import { ARC_CHAIN_ID } from '@/lib/arc'

/**
 * Tracks whether the connected wallet is on Arc Testnet and prompts a switch once per
 * connection. Any other network (including Arc Mainnet) is treated as wrong.
 */
export function useArcNetwork() {
  const { address, chainId, isConnected, connector } = useAccount()
  const { switchChain, isPending, error, reset } = useSwitchChain()
  const prompted = useRef<string | null>(null)

  const isWrongNetwork = isConnected && chainId !== ARC_CHAIN_ID
  const switchToArc = () => switchChain({ chainId: ARC_CHAIN_ID })

  useEffect(() => {
    if (!isConnected || !address || !connector) {
      prompted.current = null
      return
    }
    if (chainId === ARC_CHAIN_ID) {
      reset()
      return
    }
    const key = `${connector.uid}:${address}`
    if (prompted.current === key) return
    prompted.current = key
    switchChain({ chainId: ARC_CHAIN_ID })
  }, [isConnected, address, chainId, connector, switchChain, reset])

  return { isWrongNetwork, isSwitching: isPending, switchError: error, switchToArc, walletChainId: chainId }
}

export type RpcHealth =
  | { status: 'checking' }
  | { status: 'online'; blockNumber: bigint }
  | { status: 'offline' }
  | { status: 'mismatch'; chainId: number }

/** Confirms the configured RPC is reachable and really serves Arc Testnet (chain ID 5042002). */
export function useRpcHealth(): RpcHealth {
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const { data, isLoading, isError } = useQuery({
    queryKey: ['rpc-health'],
    enabled: Boolean(client),
    refetchInterval: 8_000,
    retry: 1,
    queryFn: async () => {
      if (!client) throw new Error('No RPC client')
      const [id, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()])
      return { id, blockNumber }
    },
  })

  if (data) return data.id === ARC_CHAIN_ID ? { status: 'online', blockNumber: data.blockNumber } : { status: 'mismatch', chainId: data.id }
  if (isError) return { status: 'offline' }
  return isLoading || !client ? { status: 'checking' } : { status: 'offline' }
}
