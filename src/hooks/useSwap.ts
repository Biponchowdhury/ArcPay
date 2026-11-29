import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAccount, useReadContracts } from 'wagmi'
import { erc20Abi } from 'viem'
import { ARC_CHAIN_ID, USDC_ADDRESS } from '@/lib/arc'
import { createSwapContext, describeSwapError, EURC_ADDRESS, SWAP_CHAIN, type SwapToken } from '@/lib/swap'

export function useDebounced<T>(value: T, delay = 500): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** Loads Circle App Kit and an adapter for the connected wallet. */
export function useSwapContext(enabled: boolean) {
  const { address, connector } = useAccount()
  return useQuery({
    queryKey: ['swap-context', connector?.uid, address],
    enabled: enabled && Boolean(connector && address),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
    queryFn: async () => {
      if (!connector) throw new Error('No wallet connected')
      const provider = await connector.getProvider()
      return createSwapContext(provider as Parameters<typeof createSwapContext>[0])
    },
  })
}

/** USDC and EURC balances (6 decimals) plus an onchain check that the EURC contract is really EURC. */
export function useSwapBalances() {
  const { address } = useAccount()
  const eurc = EURC_ADDRESS
  // Without a configured EURC address the EURC reads below are ignored (they point at USDC only to keep the call shape fixed).
  const token = eurc ?? USDC_ADDRESS
  const { data, isLoading, isError } = useReadContracts({
    allowFailure: true,
    query: { enabled: Boolean(address), refetchInterval: 10_000 },
    contracts: [
      { address: USDC_ADDRESS, abi: erc20Abi, functionName: 'balanceOf', args: address ? [address] : undefined, chainId: ARC_CHAIN_ID },
      { address: token, abi: erc20Abi, functionName: 'balanceOf', args: address ? [address] : undefined, chainId: ARC_CHAIN_ID },
      { address: token, abi: erc20Abi, functionName: 'symbol', chainId: ARC_CHAIN_ID },
      { address: token, abi: erc20Abi, functionName: 'decimals', chainId: ARC_CHAIN_ID },
    ],
  })

  const usdc = data?.[0]?.status === 'success' ? (data[0].result) : undefined
  const eurcBalance = eurc && data?.[1]?.status === 'success' ? (data[1].result) : undefined
  const eurcVerified = Boolean(eurc) && data?.[2]?.result === 'EURC' && data?.[3]?.result === 6

  return {
    balances: { USDC: usdc, EURC: eurcBalance } as Record<SwapToken, bigint | undefined>,
    eurcVerified,
    eurcConfigured: Boolean(eurc),
    isLoading,
    isError,
  }
}

/** A live quote from the swap service. The swap itself only runs from a button click. */
export function useSwapQuote(params: { tokenIn: SwapToken; tokenOut: SwapToken; amount: string; slippageBps: number; enabled: boolean }) {
  const { address } = useAccount()
  const context = useSwapContext(params.enabled)
  const ctx = context.data
  const query = useQuery({
    queryKey: ['swap-quote', address, params.tokenIn, params.tokenOut, params.amount, params.slippageBps],
    enabled: params.enabled && Boolean(ctx),
    refetchInterval: 20_000,
    retry: false,
    queryFn: async () => {
      if (!ctx) throw new Error('Swap kit not ready')
      return ctx.kit.estimateSwap({
        from: { adapter: ctx.adapter, chain: SWAP_CHAIN },
        tokenIn: params.tokenIn,
        tokenOut: params.tokenOut,
        amountIn: params.amount,
        config: { slippageBps: params.slippageBps },
      })
    },
  })

  return {
    estimate: query.data,
    isQuoting: query.isFetching && !query.data,
    isRefreshing: query.isFetching,
    error: query.error ? describeSwapError(query.error) : context.error ? 'Could not load the swap service. Refresh and try again.' : undefined,
    contextReady: Boolean(ctx),
    contextLoading: context.isLoading,
  }
}
