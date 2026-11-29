import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { isAddressEqual, type Address } from 'viem'
import { EXPLORER_API_URL, USDC_ADDRESS } from '@/lib/arc'

export interface HistoryItem {
  key: string
  hash: string
  direction: 'sent' | 'received' | 'self'
  counterparty: string
  /** Raw 6-decimal USDC amount. */
  amount: bigint
  timestamp: number
  status: 'confirmed' | 'failed'
}

interface AddressRef {
  hash: string
}
interface TransferDto {
  transaction_hash: string
  log_index: number
  timestamp: string | null
  from: AddressRef
  to: AddressRef
  token: { address_hash: string }
  total: { value: string | null } | null
}
interface TransferPage {
  items: TransferDto[]
  next_page_params: Record<string, string | number | null> | null
}
interface TxDto {
  hash: string
  status: string | null
  timestamp: string | null
  to: AddressRef | null
  method: string | null
  decoded_input: { parameters: { name: string; value: string }[] } | null
}
interface TxPage {
  items: TxDto[]
}

async function getJson<T>(path: string, params?: Record<string, string | number | null>): Promise<T> {
  const url = new URL(`${EXPLORER_API_URL}${path}`)
  for (const [key, value] of Object.entries(params ?? {})) if (value !== null) url.searchParams.set(key, String(value))
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`Explorer request failed (${response.status})`)
  return (await response.json()) as T
}

function mapTransfer(dto: TransferDto, me: Address): HistoryItem | null {
  if (dto.token.address_hash.toLowerCase() !== USDC_ADDRESS.toLowerCase()) return null
  if (!dto.total?.value || !dto.timestamp) return null
  const outgoing = dto.from.hash.toLowerCase() === me.toLowerCase()
  const incoming = dto.to.hash.toLowerCase() === me.toLowerCase()
  return {
    key: `${dto.transaction_hash}:${dto.log_index}`,
    hash: dto.transaction_hash,
    direction: outgoing && incoming ? 'self' : outgoing ? 'sent' : 'received',
    counterparty: outgoing ? dto.to.hash : dto.from.hash,
    amount: BigInt(dto.total.value),
    timestamp: Date.parse(dto.timestamp),
    status: 'confirmed',
  }
}

/**
 * Real USDC transfer history from the Arc Testnet explorer index. Each transfer is an
 * event emitted by a transaction that succeeded onchain, so it is shown as confirmed.
 */
export function useTransferHistory(address: Address | undefined) {
  return useInfiniteQuery({
    queryKey: ['history', 'transfers', address],
    enabled: Boolean(address),
    refetchInterval: 15_000,
    initialPageParam: null as Record<string, string | number | null> | null,
    queryFn: ({ pageParam }) =>
      getJson<TransferPage>(`/addresses/${address}/token-transfers`, {
        type: 'ERC-20',
        token: USDC_ADDRESS,
        ...(pageParam ?? {}),
      }),
    getNextPageParam: (last) => last.next_page_params,
    select: (data) => ({
      pages: data.pages,
      items: data.pages.flatMap((page) =>
        page.items.map((dto) => mapTransfer(dto, address as Address)).filter((item): item is HistoryItem => item !== null),
      ),
    }),
  })
}

/**
 * Outgoing USDC transfers by this wallet that reverted onchain (they emit no transfer event,
 * so the transfer index never lists them). Read from the explorer's transaction list.
 */
export function useFailedTransfers(address: Address | undefined) {
  return useQuery({
    queryKey: ['history', 'failed', address],
    enabled: Boolean(address),
    refetchInterval: 30_000,
    queryFn: async (): Promise<HistoryItem[]> => {
      const page = await getJson<TxPage>(`/addresses/${address}/transactions`, { filter: 'from' })
      const items: HistoryItem[] = []
      for (const tx of page.items) {
        if (tx.status !== 'error' || !tx.to || !tx.timestamp) continue
        if (!isAddressEqual(tx.to.hash as Address, USDC_ADDRESS)) continue
        const params = tx.decoded_input?.parameters ?? []
        const to = params.find((p) => p.name === 'to' || p.name === 'recipient')?.value
        const value = params.find((p) => p.name === 'value' || p.name === 'amount')?.value
        if (!to || !value || !/^\d+$/.test(value)) continue
        items.push({
          key: `${tx.hash}:failed`,
          hash: tx.hash,
          direction: 'sent',
          counterparty: to,
          amount: BigInt(value),
          timestamp: Date.parse(tx.timestamp),
          status: 'failed',
        })
      }
      return items
    },
  })
}
