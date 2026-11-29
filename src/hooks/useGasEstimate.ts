import { useQuery } from '@tanstack/react-query'
import { erc20Abi, type Address } from 'viem'
import { usePublicClient } from 'wagmi'
import { Amount, gasTokenDecimalsFor } from '@/onchain-money'
import { ARC_CHAIN_ID, USDC_ADDRESS } from '@/lib/arc'

/**
 * Estimates the network fee of an ERC-20 USDC transfer from the live RPC.
 * On Arc the fee is paid in USDC (the native view, 18 decimals), so the result is a
 * gas-view Amount. It is an estimate: the final fee is set by the network at inclusion.
 */
export function useGasEstimate(params: { from?: Address; to?: Address; amount?: bigint; enabled: boolean }) {
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const { from, to, amount, enabled } = params

  return useQuery({
    queryKey: ['gas-estimate', from, to, amount?.toString()],
    enabled: enabled && Boolean(client && from && to && amount),
    refetchInterval: 20_000,
    retry: 1,
    queryFn: async () => {
      if (!client || !from || !to || !amount) throw new Error('Missing estimate inputs')
      const [gas, gasPrice] = await Promise.all([
        client.estimateContractGas({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'transfer',
          args: [to, amount],
          account: from,
        }),
        client.getGasPrice(),
      ])
      return { gas, fee: Amount.fromRaw(gas * gasPrice, gasTokenDecimalsFor(ARC_CHAIN_ID)) }
    },
  })
}
