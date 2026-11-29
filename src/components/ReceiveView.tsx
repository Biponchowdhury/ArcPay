import { useEffect, useMemo, useRef, useState } from 'react'
import { useAccount } from 'wagmi'
import { QRCodeCanvas } from 'qrcode.react'
import { CheckCircle2, Download, ExternalLink, Lock, Mail, Send as SendIcon, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { AmountError, parseAmount } from '@/onchain-money'
import { ARC_CHAIN_ID, txUrl } from '@/lib/arc'
import { displayUsdc, relativeTime, shortAddress } from '@/lib/format'
import { buildCheckoutLink, cleanText, MEMO_MAX } from '@/lib/invoices'
import { buildWalletUri, LINK_EXPIRY, shareTargets, type LinkExpiry } from '@/lib/paylink'
import { getShareBase } from '@/lib/share'
import { useActivity } from '@/hooks/useActivity'
import { CopyButton, Notice, PageTitle } from './ui'

type QrMode = 'address' | 'link' | 'wallet'

const QR_MODES: { value: QrMode; label: string; hint: string }[] = [
  { value: 'address', label: 'Address', hint: 'Scan to get your wallet address.' },
  { value: 'link', label: 'Payment link', hint: 'Scan to open a prefilled payment page in ArcPay.' },
  { value: 'wallet', label: 'Wallet scan', hint: 'For wallets that read payment-request QR codes. Not every wallet supports it.' },
]

export function ReceiveView({ initialAmount, onBack }: { initialAmount?: string; onBack: () => void }) {
  const { address } = useAccount()
  const activity = useActivity(address)
  const [amount, setAmount] = useState(initialAmount ?? '')
  const [memo, setMemo] = useState('')
  const [expiry, setExpiry] = useState<{ choice: LinkExpiry; anchor: number }>(() => ({ choice: 'none', anchor: Date.now() }))
  const [lock, setLock] = useState(true)
  const [mode, setMode] = useState<QrMode>(initialAmount ? 'link' : 'address')
  const [base, setBase] = useState<string>()
  const [openedAt] = useState(() => Date.now())
  const canvasWrap = useRef<HTMLDivElement>(null)
  const announced = useRef(new Set<string>())

  // Resolve the share-safe base once, so copy and share work inside a click handler.
  useEffect(() => {
    let live = true
    void getShareBase().then((value) => live && setBase(value))
    return () => { live = false }
  }, [])

  const amountState = useMemo(() => {
    if (!amount) return { ok: true, value: '', raw: undefined as bigint | undefined }
    try {
      const parsed = parseAmount(ARC_CHAIN_ID, amount)
      return parsed.isPositive() ? { ok: true, value: parsed.toString(), raw: parsed.raw } : { ok: false, value: '', raw: undefined }
    } catch (error) {
      return error instanceof AmountError ? { ok: false, value: '', raw: undefined } : { ok: false, value: '', raw: undefined }
    }
  }, [amount])

  const note = cleanText(memo, MEMO_MAX)
  const expiresAt = useMemo(() => {
    const ms = LINK_EXPIRY.find((o) => o.value === expiry.choice)?.ms ?? 0
    return ms ? expiry.anchor + ms : undefined
  }, [expiry])

  const link = useMemo(() => {
    if (!base || !address || !amountState.ok) return undefined
    return buildCheckoutLink(base, { to: address, amount: amountState.value || undefined, memo: note || undefined, exp: expiresAt, lock: lock && Boolean(amountState.value) })
  }, [base, address, amountState, note, expiresAt, lock])

  const walletUri = address && amountState.ok ? buildWalletUri(address, amountState.raw) : undefined
  const qrValue = mode === 'address' ? address : mode === 'link' ? link : walletUri

  // Incoming payments since this page was opened, detected from the chain.
  const incoming = useMemo(
    () => activity.items.filter((t) => t.direction === 'received' && t.status === 'confirmed' && t.timestamp >= openedAt - 15_000).slice(0, 3),
    [activity.items, openedAt],
  )
  useEffect(() => {
    for (const payment of incoming) {
      if (announced.current.has(payment.key)) continue
      announced.current.add(payment.key)
      toast.success(`Received ${displayUsdc(payment.amount)} USDC`, { description: `From ${shortAddress(payment.counterparty)}` })
    }
  }, [incoming])

  if (!address) return null
  const activeHint = QR_MODES.find((m) => m.value === mode)?.hint

  const shareText = amountState.value ? `Please pay ${amountState.value} USDC${note ? ` for ${note}` : ''} on Arc Testnet.` : 'Pay me in USDC on Arc Testnet.'

  const share = async () => {
    if (!link) return
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ArcPay payment request', text: shareText, url: link })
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

  const downloadQr = () => {
    const canvas = canvasWrap.current?.querySelector('canvas')
    if (!canvas) return
    const anchor = document.createElement('a')
    anchor.href = canvas.toDataURL('image/png')
    anchor.download = `arcpay-${mode}-qr.png`
    anchor.click()
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <PageTitle title="Receive USDC" subtitle="Smart payment link and QR code" onBack={onBack} />

      {incoming.length > 0 && (
        <div className="mb-4 space-y-2" aria-live="polite">
          {incoming.map((payment) => (
            <Notice
              key={payment.key}
              tone="success"
              icon={<CheckCircle2 className="size-5" />}
              action={
                <a href={txUrl(payment.hash)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  View <ExternalLink className="size-3" />
                </a>
              }
            >
              <span className="font-semibold tabular-nums">+{displayUsdc(payment.amount)} USDC</span> from <span className="mono">{shortAddress(payment.counterparty)}</span> · {relativeTime(payment.timestamp)}
              {amountState.raw !== undefined && payment.amount === amountState.raw && <span className="ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'rgba(141,216,159,0.2)', color: 'var(--success)' }}>Matches your request</span>}
            </Notice>
          ))}
        </div>
      )}

      <div className="card p-5">
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl p-1" style={{ background: 'rgba(255,255,255,0.06)' }} role="tablist" aria-label="QR code content">
          {QR_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="tab"
              aria-selected={mode === m.value}
              onClick={() => setMode(m.value)}
              className="min-h-10 rounded-xl text-xs font-semibold transition-colors sm:text-sm"
              style={mode === m.value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { color: 'var(--muted)' }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex justify-center">
          <div ref={canvasWrap} className="flex size-[232px] items-center justify-center rounded-3xl bg-white p-3">
            {qrValue ? (
              <QRCodeCanvas value={qrValue} size={416} level="M" bgColor="#ffffff" fgColor="#0d1b2f" style={{ width: 208, height: 208 }} title={`${mode} QR code`} />
            ) : (
              <p className="px-6 text-center text-xs text-slate-500">Enter a valid amount to generate this QR code.</p>
            )}
          </div>
        </div>
        <p className="mt-2 text-center text-xs text-pretty" style={{ color: 'var(--subtle)' }}>{activeHint}</p>
        <div className="mt-3 flex justify-center">
          <button type="button" className="btn btn-ghost !min-h-9 !px-3 !text-xs" onClick={downloadQr} disabled={!qrValue}>
            <Download className="size-4" /> Download QR (PNG)
          </button>
        </div>

        <div className="mt-5">
          <div className="label mb-2">Your Arc Testnet address</div>
          <div className="inner flex items-center gap-1 py-2 pl-3 pr-1.5">
            <span className="mono min-w-0 flex-1 break-all text-xs leading-relaxed">{address}</span>
            <CopyButton value={address} label="Copy wallet address" />
          </div>
        </div>

        <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--border)' }}>
          <h2 className="label mb-3">Build a smart link</h2>

          <label className="text-xs font-semibold" htmlFor="request-amount" style={{ color: 'var(--muted)' }}>Amount (optional)</label>
          <div className="inner mt-1.5 flex items-center gap-2 px-4 py-3" style={!amountState.ok ? { borderColor: 'var(--danger)' } : undefined}>
            <input
              id="request-amount"
              className="field display text-2xl font-bold tabular-nums"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                const value = event.target.value.replace(',', '.')
                if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
              }}
              placeholder="Any amount"
              autoComplete="off"
            />
            <span className="text-sm font-semibold" style={{ color: 'var(--subtle)' }}>USDC</span>
          </div>
          {!amountState.ok && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>Enter an amount greater than zero, up to 6 decimals.</p>}

          <label className="mt-4 block text-xs font-semibold" htmlFor="request-note" style={{ color: 'var(--muted)' }}>Note (optional)</label>
          <div className="inner mt-1.5 px-4 py-3">
            <input id="request-note" className="field text-sm" value={memo} maxLength={MEMO_MAX} onChange={(e) => setMemo(e.target.value)} placeholder="Dinner split, invoice 42…" autoComplete="off" />
          </div>

          <div className="mt-4 text-xs font-semibold" id="request-exp" style={{ color: 'var(--muted)' }}>Link expires</div>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5" role="radiogroup" aria-labelledby="request-exp">
            {LINK_EXPIRY.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={expiry.choice === option.value}
                onClick={() => setExpiry({ choice: option.value, anchor: Date.now() })}
                className="min-h-10 rounded-xl px-1 text-xs font-semibold transition-colors"
                style={expiry.choice === option.value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'rgba(255,255,255,0.06)', color: 'var(--muted)', border: '1px solid var(--border)' }}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="mt-4 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-1" style={{ opacity: amountState.value ? 1 : 0.45 }}>
            <span className="flex items-center gap-2 text-sm">
              <Lock className="size-4" style={{ color: 'var(--accent)' }} />
              Lock the amount
              <span className="text-xs" style={{ color: 'var(--subtle)' }}>(payer cannot change it)</span>
            </span>
            <input type="checkbox" className="size-5 accent-[#acc6e9]" checked={lock && Boolean(amountState.value)} disabled={!amountState.value} onChange={(e) => setLock(e.target.checked)} />
          </label>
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
          {link && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {shareTargets(link, shareText).map((target) => (
                <a
                  key={target.id}
                  href={target.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost !min-h-10 !px-2 !text-xs"
                >
                  {target.id === 'email' ? <Mail className="size-4" /> : <SendIcon className="size-4" />} {target.label}
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="mt-5">
          <Notice tone="info">
            Receiving is free. Senders pay the network fee, and you do not need to approve or send anything. New payments appear above as soon as the chain confirms them. For tracked invoices, use Merchant.
          </Notice>
        </div>
      </div>
    </div>
  )
}
