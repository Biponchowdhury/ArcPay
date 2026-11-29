import { useEffect, useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { ArrowDownLeft, ArrowUpRight, BarChart3, CalendarClock, ChevronRight, Store } from 'lucide-react'
import { addressUrl } from '@/lib/arc'
import { displayUsdc, relativeTime, shortAddress } from '@/lib/format'
import { computeInsights, dayStart, percentChange, type InsightRange } from '@/lib/insights'
import { frequencyLabel, isDue } from '@/lib/schedules'
import { invoiceStatus, totalRaw } from '@/lib/invoices'
import { useActivity } from '@/hooks/useActivity'
import type { MerchantStore } from '@/hooks/useMerchant'
import type { ScheduleStore } from '@/hooks/useSchedules'
import { PageTitle, Skeleton } from '../ui'

const MAX_LOADED = 400
const RANGES: { value: InsightRange; label: string }[] = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 'all', label: 'All loaded' },
]

export function InsightsView({
  schedules,
  merchant,
  onBack,
  onOpenRecurring,
  onOpenMerchant,
}: {
  schedules: ScheduleStore
  merchant: MerchantStore
  onBack: () => void
  onOpenRecurring: () => void
  onOpenMerchant: () => void
}) {
  const { address } = useAccount()
  const activity = useActivity(address)
  const [range, setRange] = useState<InsightRange>(30)
  const [openedAt] = useState(() => Date.now())
  const now = schedules.now > openedAt ? schedules.now : openedAt

  // Load older transfers until the selected period (and the one before it) is covered, within a cap.
  const { items, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = activity
  const oldest = items.length ? items[items.length - 1].timestamp : Infinity
  const needed = range === 'all' ? 0 : dayStart(now, range * 2 - 1)
  useEffect(() => {
    if (isLoading || !hasNextPage || isFetchingNextPage || items.length >= MAX_LOADED) return
    if (oldest > needed) void fetchNextPage()
  }, [isLoading, hasNextPage, isFetchingNextPage, items.length, oldest, needed, fetchNextPage])

  const coversPrevious = !hasNextPage || oldest <= needed
  const insights = useMemo(() => computeInsights(items, now, range, coversPrevious), [items, now, range, coversPrevious])
  const loadingMore = hasNextPage && items.length < MAX_LOADED && oldest > needed
  const truncated = hasNextPage && !loadingMore

  const transfers = insights.current.sentCount + insights.current.receivedCount
  const maxDay = insights.days.reduce((max, day) => (day.sent > max ? day.sent : day.received > max ? day.received : max), 0n)
  const barHeight = (value: bigint) => (value === 0n || maxDay === 0n ? 0 : Math.max(3, Math.round((Number(value) / Number(maxDay)) * 100)))

  const upcoming = [...schedules.items].filter((s) => !s.paused).sort((a, b) => a.nextDue - b.nextDue).slice(0, 3)
  const paidInvoices = merchant.invoices.filter((i) => i.paid)
  const merchantReceived = paidInvoices.reduce((sum, i) => sum + totalRaw(i), 0n)
  const awaiting = merchant.invoices.filter((i) => invoiceStatus(i, now) === 'pending').length

  if (!address) return null

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageTitle title="Insights" subtitle="Your USDC activity on Arc Testnet" onBack={onBack} />

      <div className="mb-5 grid grid-cols-3 gap-1 rounded-2xl p-1 sm:max-w-sm" style={{ background: 'rgba(255,255,255,0.06)' }} role="tablist" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            key={String(r.value)}
            type="button"
            role="tab"
            aria-selected={range === r.value}
            onClick={() => setRange(r.value)}
            className="min-h-10 rounded-xl text-xs font-semibold transition-colors sm:text-sm"
            style={range === r.value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { color: 'var(--muted)' }}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full !rounded-3xl" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="card p-10 text-center">
          <BarChart3 className="mx-auto size-8" style={{ color: 'var(--subtle)' }} />
          <p className="display mt-3 text-lg font-semibold">No activity to analyse yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-pretty" style={{ color: 'var(--subtle)' }}>
            Send or receive some USDC and your income, spending and top contacts will show up here.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Received" icon={<ArrowDownLeft className="size-4" />} tone="var(--success)" value={displayUsdc(insights.current.received)} sub={`${insights.current.receivedCount} payments`} delta={insights.previous ? percentChange(insights.current.received, insights.previous.received) : undefined} />
            <Stat label="Sent" icon={<ArrowUpRight className="size-4" />} tone="var(--accent)" value={displayUsdc(insights.current.sent)} sub={`${insights.current.sentCount} payments`} delta={insights.previous ? percentChange(insights.current.sent, insights.previous.sent) : undefined} />
            <Stat label="Net flow" tone={insights.net >= 0n ? 'var(--success)' : 'var(--danger)'} value={`${insights.net > 0n ? '+' : insights.net < 0n ? '-' : ''}${displayUsdc(insights.net < 0n ? -insights.net : insights.net)}`} sub="Received minus sent" />
            <Stat label="Average payment" tone="var(--ink-2)" value={displayUsdc(insights.average)} sub={transfers ? `Largest in ${displayUsdc(insights.largestReceived)} · out ${displayUsdc(insights.largestSent)}` : 'No payments in this period'} />
          </div>

          {(loadingMore || isFetchingNextPage) && <p className="mt-3 text-xs" style={{ color: 'var(--subtle)' }}>Loading older transfers…</p>}
          {truncated && <p className="mt-3 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>Based on your latest {items.length} transfers. Older history is not included.</p>}

          <section className="card mt-5 p-5" aria-label="Daily activity chart">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="label">Daily activity (last 30 days)</h2>
              <div className="flex items-center gap-4 text-xs" style={{ color: 'var(--muted)' }}>
                <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-sm" style={{ background: 'var(--success)' }} /> Received</span>
                <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-sm" style={{ background: 'var(--accent)' }} /> Sent</span>
              </div>
            </div>
            <div className="flex h-40 items-end gap-[3px]" role="img" aria-label={`Bar chart of USDC received and sent per day over the last 30 days. Total received ${displayUsdc(insights.days.reduce((s, d) => s + d.received, 0n))}, total sent ${displayUsdc(insights.days.reduce((s, d) => s + d.sent, 0n))}.`}>
              {insights.days.map((day) => (
                <div
                  key={day.start}
                  className="flex h-full min-w-0 flex-1 items-end justify-center gap-px"
                  title={`${new Date(day.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: received ${displayUsdc(day.received)}, sent ${displayUsdc(day.sent)} USDC`}
                >
                  <div className="w-full max-w-2 rounded-t-sm" style={{ height: `${barHeight(day.received)}%`, background: 'var(--success)' }} />
                  <div className="w-full max-w-2 rounded-t-sm" style={{ height: `${barHeight(day.sent)}%`, background: 'var(--accent)' }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[10px]" style={{ color: 'var(--subtle)' }} aria-hidden>
              <span>{new Date(insights.days[0].start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
              <span>Today</span>
            </div>
            <table className="sr-only">
              <caption>USDC received and sent per day</caption>
              <thead><tr><th>Day</th><th>Received</th><th>Sent</th></tr></thead>
              <tbody>
                {insights.days.filter((d) => d.sent > 0n || d.received > 0n).map((d) => (
                  <tr key={d.start}><td>{new Date(d.start).toLocaleDateString('en-US')}</td><td>{displayUsdc(d.received)}</td><td>{displayUsdc(d.sent)}</td></tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <section className="card p-5" aria-label="Top contacts">
              <h2 className="label mb-3">Top contacts</h2>
              {insights.counterparties.length === 0 ? (
                <p className="py-4 text-sm" style={{ color: 'var(--subtle)' }}>No transfers in this period.</p>
              ) : (
                <ul className="space-y-2.5">
                  {insights.counterparties.map((c) => (
                    <li key={c.address} className="inner flex items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <a href={addressUrl(c.address)} target="_blank" rel="noopener noreferrer" className="mono text-xs hover:underline" title={c.address}>{shortAddress(c.address, 8, 6)}</a>
                        <div className="text-xs" style={{ color: 'var(--subtle)' }}>{c.count} transfer{c.count === 1 ? '' : 's'}</div>
                      </div>
                      <div className="text-right text-xs tabular-nums">
                        {c.received > 0n && <div style={{ color: 'var(--success)' }}>+{displayUsdc(c.received)}</div>}
                        {c.sent > 0n && <div style={{ color: 'var(--ink-2)' }}>-{displayUsdc(c.sent)}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {insights.failedCount > 0 && <p className="mt-3 text-xs" style={{ color: 'var(--warning)' }}>{insights.failedCount} failed attempt{insights.failedCount === 1 ? '' : 's'} in your loaded history.</p>}
            </section>

            <div className="space-y-5">
              <section className="card p-5" aria-label="Upcoming recurring payments">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="label flex items-center gap-1.5"><CalendarClock className="size-3.5" /> Upcoming</h2>
                  <button type="button" className="inline-flex items-center text-xs font-semibold" style={{ color: 'var(--accent)' }} onClick={onOpenRecurring}>Manage <ChevronRight className="size-3.5" /></button>
                </div>
                {upcoming.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--subtle)' }}>No active recurring payments.</p>
                ) : (
                  <ul className="space-y-2">
                    {upcoming.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <div className="truncate font-medium">{s.label || shortAddress(s.to)}</div>
                          <div className="text-xs" style={{ color: isDue(s, schedules.now) ? 'var(--warning)' : 'var(--subtle)' }}>
                            {isDue(s, schedules.now) ? 'Due now' : relativeTime(s.nextDue, schedules.now)} · {frequencyLabel(s.frequency)}
                          </div>
                        </div>
                        <span className="display shrink-0 font-bold tabular-nums">{s.amount}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card p-5" aria-label="Merchant summary">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="label flex items-center gap-1.5"><Store className="size-3.5" /> Merchant</h2>
                  <button type="button" className="inline-flex items-center text-xs font-semibold" style={{ color: 'var(--accent)' }} onClick={onOpenMerchant}>Open <ChevronRight className="size-3.5" /></button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div><div className="display text-lg font-bold tabular-nums">{displayUsdc(merchantReceived)}</div><div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--subtle)' }}>USDC paid</div></div>
                  <div><div className="display text-lg font-bold tabular-nums">{paidInvoices.length}</div><div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--subtle)' }}>Paid</div></div>
                  <div><div className="display text-lg font-bold tabular-nums">{awaiting}</div><div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--subtle)' }}>Awaiting</div></div>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Stat({ label, value, sub, tone, icon, delta }: { label: string; value: string; sub: string; tone: string; icon?: React.ReactNode; delta?: number }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <span className="label flex items-center gap-1.5" style={{ color: tone }}>{icon}{label}</span>
        {delta !== undefined && (
          <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums" style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--muted)' }} title="Change versus the previous period">
            {delta > 0 ? '+' : ''}{delta}%
          </span>
        )}
      </div>
      <div className="display mt-2 truncate text-2xl font-bold tabular-nums">{value}</div>
      <div className="mt-0.5 truncate text-xs" style={{ color: 'var(--subtle)' }}>USDC · {sub}</div>
    </div>
  )
}
