import { useAccount, useReadContract, useReadContracts } from 'wagmi'
import { erc20Abi } from 'viem'
import {
  ARC_CHAIN_ID,
  USDC_ADDRESS,
  USDC_ADDRESS_MATCHES_OFFICIAL,
  USDC_DECIMALS_EXPECTED,
} from '@/lib/arc'

/** ERC-20 USDC balance (6 decimals) of the connected wallet, read from Arc Testnet. */
export function useUsdcBalance() {
  const { address } = useAccount()
  return useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: Boolean(address), refetchInterval: 8_000 },
  })
}

export type TokenCheck =
  | { status: 'checking' }
  | { status: 'verified' }
  | { status: 'failed'; reason: string }

/**
 * Verifies the USDC contract before transfers are enabled: the configured address must be
 * the official Arc Testnet USDC, and the contract must report symbol USDC and 6 decimals.
 */
export function useTokenCheck(): TokenCheck {
  const { data, isLoading, isError } = useReadContracts({
    allowFailure: false,
    contracts: [
      { address: USDC_ADDRESS, abi: erc20Abi, functionName: 'symbol', chainId: ARC_CHAIN_ID },
      { address: USDC_ADDRESS, abi: erc20Abi, functionName: 'decimals', chainId: ARC_CHAIN_ID },
    ],
    query: { staleTime: 5 * 60_000 },
  })

  if (!USDC_ADDRESS_MATCHES_OFFICIAL) {
    return { status: 'failed', reason: 'The configured USDC address is not the official Arc Testnet USDC contract.' }
  }
  if (isLoading) return { status: 'checking' }
  if (isError || !data) return { status: 'failed', reason: 'Could not read the USDC contract from the RPC.' }
  const [symbol, decimals] = data
  if (symbol !== 'USDC' || decimals !== USDC_DECIMALS_EXPECTED) {
    return { status: 'failed', reason: 'The token contract did not report USDC with 6 decimals.' }
  }
  return { status: 'verified' }
}
