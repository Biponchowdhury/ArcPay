import { useEffect, useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { Download, Store } from 'lucide-react'
import { displayUsdc, shortAddress } from '@/lib/format'
import { getShareBase } from '@/lib/share'
import { invoiceStatus, invoicesToCsv, matchInvoices, totalRaw } from '@/lib/invoices'
import { useActivity } from '@/hooks/useActivity'
import type { MerchantStore } from '@/hooks/useMerchant'
import { Notice, PageTitle } from '../ui'
import { InvoiceCard } from './InvoiceCard'
import { InvoiceForm } from './InvoiceForm'

const MAX_HISTORY_SCAN = 200

export function MerchantView({ store, onBack }: { store: MerchantStore; onBack: () => void }) {
  const { address } = useAccount()
  const activity = useActivity(address)
  const [base, setBase] = useState<string>()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let live = true
    void getShareBase().then((value) => live && setBase(value))
    return () => { live = false }
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])

  const { invoices, markPaid } = store
  const pending = useMemo(() => invoices.filter((i) => !i.paid && !i.cancelled), [invoices])

  // Confirm payments: an incoming USDC transfer of the exact invoice amount, after it was created.
  const { items, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = activity
  useEffect(() => {
    if (!pending.length || isLoading) return
    for (const [id, transfer] of matchInvoices(pending, items)) {
      const invoice = pending.find((i) => i.id === id)
      if (!invoice) continue
      markPaid(id, {
        hash: transfer.hash,
        from: transfer.counterparty,
        at: transfer.timestamp,
        late: invoice.expiresAt !== undefined && transfer.timestamp > invoice.expiresAt,
      })
    }
  }, [pending, items, isLoading, markPaid])

  // Older open invoices may predate the first page of history: load further back, within a cap.
  const earliest = pending.length ? Math.min(...pending.map((i) => i.createdAt)) - 120_000 : 0
  useEffect(() => {
    if (!pending.length || isLoading || !hasNextPage || isFetchingNextPage) return
    const oldest = items.length ? items[items.length - 1].timestamp : Infinity
    if (oldest > earliest && items.length < MAX_HISTORY_SCAN) void fetchNextPage()
  }, [pending.length, items, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage, earliest])

  const stats = useMemo(() => {
    const paid = invoices.filter((i) => i.paid)
    return {
      received: paid.reduce((sum, i) => sum + totalRaw(i), 0n),
      paidCount: paid.length,
      awaiting: invoices.filter((i) => invoiceStatus(i, now) === 'pending').length,
    }
  }, [invoices, now])

  const exportCsv = () => {
    const blob = new Blob([invoicesToCsv(invoices, now)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `arcpay-invoices-${new Date(now).toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (!address) return null

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageTitle title="Merchant payments" subtitle={`Get paid to ${shortAddress(address)} on Arc Testnet`} onBack={onBack} />

      <div className="mb-4">
        <Notice tone="info" icon={<Store className="size-5" />}>
          Create an invoice, share its checkout link or QR code, and ArcPay marks it paid once the exact USDC amount arrives in your wallet. Payments go straight to you, with no middleman and no custody. Invoices are saved in this browser only, and payments are detected while ArcPay is open.
        </Notice>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-3">
        <Stat label="Received" value={`${displayUsdc(stats.received)}`} unit="USDC" />
        <Stat label="Paid" value={String(stats.paidCount)} unit="invoices" />
        <Stat label="Awaiting" value={String(stats.awaiting)} unit="invoices" />
      </div>

      <div className="grid gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <InvoiceForm store={store} onCreated={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />

        <section aria-label="Invoices" className="space-y-3">
          {invoices.length > 0 && (
            <div className="flex justify-end">
              <button type="button" className="btn btn-ghost !min-h-9 !px-3 !text-xs" onClick={exportCsv}>
                <Download className="size-4" /> Export CSV
              </button>
            </div>
          )}
          {invoices.length === 0 ? (
            <div className="card p-8 text-center">
              <Store className="mx-auto size-8" style={{ color: 'var(--subtle)' }} />
              <p className="display mt-3 text-lg font-semibold">No invoices yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--subtle)' }}>
                Create your first invoice to get a checkout link and QR code for your customer.
              </p>
            </div>
          ) : (
            invoices.map((invoice) => (
              <InvoiceCard
                key={invoice.id}
                invoice={invoice}
                now={now}
                base={base}
                merchant={address}
                businessName={store.name}
                onCancel={() => store.cancel(invoice.id)}
                onDelete={() => store.remove(invoice.id)}
              />
            ))
          )}
        </section>
      </div>
    </div>
  )
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="card p-4">
      <div className="label">{label}</div>
      <div className="display mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</div>
      <div className="text-xs" style={{ color: 'var(--subtle)' }}>{unit}</div>
    </div>
  )
}

export function MerchantEntry({ store, now, onOpen }: { store: MerchantStore; now: number; onOpen: () => void }) {
  const awaiting = store.invoices.filter((i) => invoiceStatus(i, now) === 'pending').length
  return (
    <button type="button" onClick={onOpen} className="card tile">
      <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
        <Store className="size-5" />
      </div>
      <div>
        <div className="display text-base font-semibold">Merchant</div>
        <p className="mt-0.5 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
          {awaiting ? `${awaiting} invoice${awaiting === 1 ? '' : 's'} awaiting payment` : 'Invoices, checkout links and QR codes.'}
        </p>
      </div>
    </button>
  )
}
