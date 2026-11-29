import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { ARC_CHAIN_ID } from '@/lib/arc'
import { parseAmount } from '@/onchain-money'
import { EXPIRY_OPTIONS, MEMO_MAX, NAME_MAX, cleanText, type ExpiryValue, type Invoice } from '@/lib/invoices'
import type { MerchantStore } from '@/hooks/useMerchant'

export function InvoiceForm({ store, onCreated }: { store: MerchantStore; onCreated: (invoice: Invoice) => void }) {
  const [memo, setMemo] = useState('')
  const [price, setPrice] = useState('')
  const [expiry, setExpiry] = useState<ExpiryValue>('24h')
  const [showErrors, setShowErrors] = useState(false)

  let priceError: string | undefined
  try {
    if (!parseAmount(ARC_CHAIN_ID, price || '0').isPositive()) priceError = 'Price must be greater than zero.'
  } catch {
    priceError = 'Enter a valid price.'
  }
  const memoError = cleanText(memo, MEMO_MAX) ? undefined : 'Add a short description, such as "Order #1042".'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setShowErrors(true)
    if (priceError || memoError) return
    const ms = EXPIRY_OPTIONS.find((o) => o.value === expiry)?.ms ?? 0
    const result = store.create({
      memo: cleanText(memo, MEMO_MAX),
      base: parseAmount(ARC_CHAIN_ID, price).toString(),
      expiresAt: ms ? Date.now() + ms : undefined,
    })
    if (!result.invoice) {
      toast.error(result.error ?? 'Could not create the invoice.')
      return
    }
    toast.success('Invoice created')
    onCreated(result.invoice)
    setMemo('')
    setPrice('')
    setShowErrors(false)
  }

  return (
    <form onSubmit={submit} noValidate className="card self-start p-5">
      <h2 className="label mb-4">New invoice</h2>

      <label className="label" htmlFor="biz-name">Business name (shown at checkout)</label>
      <div className="inner mt-2 p-3">
        <input id="biz-name" className="field text-sm" value={store.name} maxLength={NAME_MAX} onChange={(e) => store.setName(cleanText(e.target.value, NAME_MAX))} placeholder="Your shop or name" autoComplete="off" />
      </div>

      <label className="label mt-4 block" htmlFor="inv-memo">Description</label>
      <div className="inner mt-2 p-3" style={showErrors && memoError ? { borderColor: 'var(--danger)' } : undefined}>
        <input id="inv-memo" className="field text-sm" value={memo} maxLength={MEMO_MAX} onChange={(e) => setMemo(e.target.value)} placeholder="Order #1042" autoComplete="off" />
      </div>
      {showErrors && memoError && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{memoError}</p>}

      <label className="label mt-4 block" htmlFor="inv-price">Price (USDC)</label>
      <div className="inner mt-2 p-3" style={showErrors && priceError ? { borderColor: 'var(--danger)' } : undefined}>
        <input
          id="inv-price"
          className="field display text-2xl font-bold tabular-nums"
          inputMode="decimal"
          value={price}
          onChange={(e) => {
            const value = e.target.value.replace(',', '.')
            if (/^\d*\.?\d{0,3}$/.test(value)) setPrice(value)
          }}
          placeholder="0.00"
          autoComplete="off"
        />
      </div>
      {showErrors && priceError && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{priceError}</p>}
      <p className="mt-1.5 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
        Up to 3 decimals. A tiny reference code (under 0.001 USDC) is added to the amount so ArcPay can match the payment to this invoice.
      </p>

      <div className="label mt-4" id="inv-exp">Link expires</div>
      <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="inv-exp">
        {EXPIRY_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={expiry === option.value}
            onClick={() => setExpiry(option.value)}
            className="min-h-11 rounded-xl text-sm font-semibold transition-colors"
            style={expiry === option.value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'rgba(255,255,255,0.06)', color: 'var(--muted)', border: '1px solid var(--border)' }}
          >
            {option.label}
          </button>
        ))}
      </div>

      <button type="submit" className="btn btn-primary mt-5 w-full">
        <Plus className="size-4" /> Create invoice
      </button>
    </form>
  )
}
