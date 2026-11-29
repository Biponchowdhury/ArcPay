import { ArrowDownLeft, ArrowUpRight, ExternalLink, Loader2, Repeat2, XCircle } from 'lucide-react'
import type { Address } from 'viem'
import { useActivity } from '@/hooks/useActivity'
import type { HistoryItem } from '@/hooks/useHistory'
import { addressUrl, txUrl } from '@/lib/arc'
import { displayUsdc, fullDate, relativeTime, shortAddress, shortHash } from '@/lib/format'
import { CopyButton, Skeleton } from './ui'

const TITLES = { sent: 'Sent', received: 'Received', self: 'Sent to self' } as const

function Row({ item }: { item: HistoryItem }) {
  const failed = item.status === 'failed'
  const Icon = failed ? XCircle : item.direction === 'received' ? ArrowDownLeft : item.direction === 'sent' ? ArrowUpRight : Repeat2
  const tone = failed ? 'var(--danger)' : item.direction === 'received' ? 'var(--success)' : 'var(--accent)'
  const sign = failed ? '' : item.direction === 'received' ? '+' : item.direction === 'sent' ? '-' : ''

  return (
    <li className="inner flex items-center gap-3 p-3.5">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${tone}22`, color: tone }}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{TITLES[item.direction]}</span>
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ background: `${failed ? 'var(--danger)' : 'var(--success)'}22`, color: failed ? 'var(--danger)' : 'var(--success)' }}
          >
            {failed ? 'Failed' : 'Confirmed'}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs" style={{ color: 'var(--subtle)' }}>
          <span>{item.direction === 'received' ? 'From' : 'To'}</span>
          <a href={addressUrl(item.counterparty)} target="_blank" rel="noopener noreferrer" className="mono underline-offset-2 hover:underline" title={item.counterparty}>
            {shortAddress(item.counterparty)}
          </a>
          <span aria-hidden>·</span>
          <time dateTime={new Date(item.timestamp).toISOString()} title={fullDate(item.timestamp)}>{relativeTime(item.timestamp)}</time>
        </div>
        <div className="mt-0.5 flex items-center gap-1 text-xs" style={{ color: 'var(--subtle)' }}>
          <span className="mono" title={item.hash}>{shortHash(item.hash)}</span>
          <CopyButton value={item.hash} label="Copy transaction hash" />
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="display text-base font-bold tabular-nums" style={{ color: failed ? 'var(--subtle)' : item.direction === 'received' ? 'var(--success)' : 'var(--ink)' }}>
          {sign}{displayUsdc(item.amount)}
        </span>
        <span className="text-[10px]" style={{ color: 'var(--subtle)' }}>USDC</span>
        <a href={txUrl(item.hash)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--accent)' }} aria-label="View transaction on Arc explorer">
          Explorer <ExternalLink className="size-3" />
        </a>
      </div>
    </li>
  )
}

export function ActivityList({
  address,
  limit,
  onViewAll,
}: {
  address: Address
  limit?: number
  onViewAll?: () => void
}) {
  const activity = useActivity(address)
  const items = limit ? activity.items.slice(0, limit) : activity.items

  return (
    <section className="card p-5" aria-label="Recent transactions">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="label">{limit ? 'Recent transactions' : 'All transactions'}</h2>
        {onViewAll && activity.items.length > 0 && (
          <button type="button" className="text-xs font-semibold" style={{ color: 'var(--accent)' }} onClick={onViewAll}>
            View all
          </button>
        )}
      </div>

      {activity.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[76px] w-full !rounded-2xl" />)}
        </div>
      ) : activity.isError ? (
        <div className="py-6 text-center">
          <p className="text-sm" style={{ color: 'var(--danger)' }}>Could not load transactions from the explorer.</p>
          <button type="button" className="btn btn-ghost mt-3" onClick={activity.refetch}>Try again</button>
        </div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center">
          <p className="display text-lg font-semibold">No transactions yet</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--subtle)' }}>
            USDC you send or receive on Arc Testnet will show up here.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => <Row key={item.key} item={item} />)}
        </ul>
      )}

      {!limit && activity.hasNextPage && (
        <button type="button" className="btn btn-ghost mt-4 w-full" onClick={() => void activity.fetchNextPage()} disabled={activity.isFetchingNextPage}>
          {activity.isFetchingNextPage ? <><Loader2 className="size-4 animate-spin" /> Loading…</> : 'Load older transactions'}
        </button>
      )}
    </section>
  )
}
