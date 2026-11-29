import { useEffect, useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { QRCodeSVG } from 'qrcode.react'
import { Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { AmountError, parseAmount } from '@/onchain-money'
import { ARC_CHAIN_ID } from '@/lib/arc'
import { getShareBase } from '@/lib/share'
import { CopyButton, Notice, PageTitle } from './ui'

type QrMode = 'address' | 'link'

export function ReceiveView({ initialAmount, onBack }: { initialAmount?: string; onBack: () => void }) {
  const { address } = useAccount()
  const [amount, setAmount] = useState(initialAmount ?? '')
  const [mode, setMode] = useState<QrMode>('address')
  const [base, setBase] = useState<string>()

  // Resolve the share-safe base once, so copy and share work inside a click handler.
  useEffect(() => {
    let live = true
    void getShareBase().then((value) => live && setBase(value))
    return () => { live = false }
  }, [])

  const amountState = useMemo(() => {
    if (!amount) return { ok: true, value: '' }
    try {
      const parsed = parseAmount(ARC_CHAIN_ID, amount)
      return parsed.isPositive() ? { ok: true, value: parsed.toString() } : { ok: false, value: '' }
    } catch (error) {
      return { ok: false, value: error instanceof AmountError ? '' : '' }
    }
  }, [amount])

  const link = useMemo(() => {
    if (!base || !address || !amountState.ok) return undefined
    const params = new URLSearchParams({ to: address })
    if (amountState.value) params.set('amount', amountState.value)
    return `${base}/?${params.toString()}`
  }, [base, address, amountState])

  if (!address) return null
  const qrValue = mode === 'address' ? address : link

  const share = async () => {
    if (!link) return
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ArcPay payment request', text: 'Pay me in USDC on Arc Testnet', url: link })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Payment link copied')
    } catch {
      toast.error('Could not copy the link.')
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <PageTitle title="Receive USDC" subtitle="Share your address or a payment request" onBack={onBack} />

      <div className="card p-5">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl p-1" style={{ background: 'rgba(255,255,255,0.06)' }} role="tablist" aria-label="QR code content">
          {(['address', 'link'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className="min-h-10 rounded-xl text-sm font-semibold transition-colors"
              style={mode === value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { color: 'var(--muted)' }}
            >
              {value === 'address' ? 'Address QR' : 'Payment link QR'}
            </button>
          ))}
        </div>

        <div className="flex justify-center">
          <div className="flex size-[232px] items-center justify-center rounded-3xl bg-white p-3">
            {qrValue ? (
              <QRCodeSVG value={qrValue} size={208} level="M" bgColor="#ffffff" fgColor="#0d1b2f" title={mode === 'address' ? 'Wallet address QR code' : 'Payment request QR code'} />
            ) : (
              <p className="px-6 text-center text-xs text-slate-500">Enter a valid amount to generate the payment link QR.</p>
            )}
          </div>
        </div>
        <p className="mt-2 text-center text-xs" style={{ color: 'var(--subtle)' }}>
          {mode === 'address' ? 'Scan to get the wallet address.' : 'Scan to open a prefilled payment request.'}
        </p>

        <div className="mt-5">
          <div className="label mb-2">Your Arc Testnet address</div>
          <div className="inner flex items-center gap-1 py-2 pl-3 pr-1.5">
            <span className="mono min-w-0 flex-1 break-all text-xs leading-relaxed">{address}</span>
            <CopyButton value={address} label="Copy wallet address" />
          </div>
        </div>

        <div className="mt-5">
          <label className="label" htmlFor="request-amount">Request amount (optional)</label>
          <div className="inner mt-2 flex items-center gap-2 px-4 py-3" style={!amountState.ok ? { borderColor: 'var(--danger)' } : undefined}>
            <input
              id="request-amount"
              className="field display text-2xl font-bold tabular-nums"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                const value = event.target.value.replace(',', '.')
                if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
              }}
              placeholder="0.00"
              autoComplete="off"
            />
            <span className="text-sm font-semibold" style={{ color: 'var(--subtle)' }}>USDC</span>
          </div>
          {!amountState.ok && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>Enter an amount greater than zero, up to 6 decimals.</p>}
        </div>

        <div className="mt-5">
          <div className="label mb-2">Payment request link</div>
          <div className="inner flex items-center gap-1 py-2 pl-3 pr-1.5">
            <span className="mono min-w-0 flex-1 truncate text-xs" title={link}>{link ?? 'Preparing link…'}</span>
            <CopyButton value={link ?? ''} label="Copy payment link" disabled={!link} />
          </div>
          <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => void share()} disabled={!link}>
            <Share2 className="size-4" /> Share payment request
          </button>
        </div>

        <div className="mt-5">
          <Notice tone="info">
            Receiving is free. Senders pay the network fee, and you do not need to approve or send anything. Only share this link on Arc Testnet.
          </Notice>
        </div>
      </div>
    </div>
  )
}
