import { useMemo } from 'react'
import type { Address } from 'viem'
import { useFailedTransfers, useTransferHistory, type HistoryItem } from './useHistory'

/** Merges confirmed transfers with reverted outgoing transfers, newest first. */
export function useActivity(address: Address | undefined) {
  const transfers = useTransferHistory(address)
  const failed = useFailedTransfers(address)

  const items = useMemo<HistoryItem[]>(() => {
    const confirmed = transfers.data?.items ?? []
    // Only show failed attempts as far back as the transfers loaded so far, so paging stays coherent.
    const oldest = transfers.hasNextPage && confirmed.length ? confirmed[confirmed.length - 1].timestamp : 0
    const failedItems = (failed.data ?? []).filter((item) => item.timestamp >= oldest)
    return [...confirmed, ...failedItems].sort((a, b) => b.timestamp - a.timestamp)
  }, [transfers.data, transfers.hasNextPage, failed.data])

  return {
    items,
    isLoading: transfers.isLoading,
    isError: transfers.isError,
    isFetching: transfers.isFetching,
    hasNextPage: transfers.hasNextPage,
    isFetchingNextPage: transfers.isFetchingNextPage,
    fetchNextPage: transfers.fetchNextPage,
    refetch: () => {
      void transfers.refetch()
      void failed.refetch()
    },
  }
}
