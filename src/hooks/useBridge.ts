import { useQuery } from '@tanstack/react-query'
import { useAccount } from 'wagmi'
import { readUsdcBalance, type BridgeChainInfo, type BridgeSpeed } from '@/lib/bridge'
import { useSwapContext } from '@/hooks/useSwap'

/** USDC balance of the connected wallet on a bridge chain, read from that chain's RPC. */
export function useChainUsdcBalance(chain: BridgeChainInfo) {
  const { address } = useAccount()
  return useQuery({
    queryKey: ['bridge-balance', chain.chainId, address],
    enabled: Boolean(address),
    refetchInterval: 15_000,
    retry: 1,
    queryFn: () => readUsdcBalance(chain, address as `0x${string}`),
  })
}

/** Fee quote for a bridge. The bridge itself only starts from a button click. */
export function useBridgeQuote(params: { from: BridgeChainInfo; to: BridgeChainInfo; amount: string; speed: BridgeSpeed; enabled: boolean }) {
  const { address } = useAccount()
  const context = useSwapContext(params.enabled)
  const ctx = context.data
  const query = useQuery({
    queryKey: ['bridge-quote', address, params.from.sdk, params.to.sdk, params.amount, params.speed],
    enabled: params.enabled && Boolean(ctx) && Boolean(address),
    retry: false,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!ctx || !address) throw new Error('Bridge kit not ready')
      return ctx.kit.estimateBridge({
        from: { adapter: ctx.adapter, chain: params.from.sdk },
        to: { chain: params.to.sdk, recipientAddress: address, useForwarder: true },
        amount: params.amount,
        config: { transferSpeed: params.speed },
      })
    },
  })
  return {
    estimate: query.data,
    isQuoting: query.isFetching && !query.data,
    failed: query.isError,
    contextReady: Boolean(ctx),
  }
}
