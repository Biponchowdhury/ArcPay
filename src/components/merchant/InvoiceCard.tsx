import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Code2, ExternalLink, QrCode, Trash2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { addressUrl, txUrl } from '@/lib/arc'
import { fullDate, relativeTime, shortAddress, shortHash } from '@/lib/format'
import { buildCheckoutLink, invoiceStatus, type Invoice, type InvoiceStatus } from '@/lib/invoices'
import { CopyButton } from '../ui'

const STATUS_STYLE: Record<InvoiceStatus, { label: string; color: string }> = {
  pending: { label: 'Awaiting payment', color: 'var(--warning)' },
  paid: { label: 'Paid', color: 'var(--success)' },
  expired: { label: 'Expired', color: 'var(--subtle)' },
  cancelled: { label: 'Cancelled', color: 'var(--subtle)' },
}

export function InvoiceCard({
  invoice,
  now,
  base,
  merchant,
  businessName,
  onCancel,
  onDelete,
}: {
  invoice: Invoice
  now: number
  base?: string
  merchant: string
  businessName: string
  onCancel: () => void
  onDelete: () => void
}) {
  const [panel, setPanel] = useState<'qr' | 'html' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const status = invoiceStatus(invoice, now)
  const style = STATUS_STYLE[status]
  const open = status === 'pending'

  const link = base
    ? buildCheckoutLink(base, { to: merchant, amount: invoice.total, inv: invoice.id, memo: invoice.memo, biz: businessName || undefined, exp: invoice.expiresAt })
    : undefined
  const html = link ? `<a href="${link}" target="_blank" rel="noopener noreferrer">Pay ${invoice.base} USDC</a>` : ''

  const toggle = (next: 'qr' | 'html') => setPanel((current) => (current === next ? null : next))

  return (
    <article className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="display truncate text-base font-semibold">{invoice.memo}</h3>
          <div className="mt-0.5 text-xs" style={{ color: 'var(--subtle)' }}>
            <span className="mono">#{invoice.id}</span> · created {relativeTime(invoice.createdAt, now)}
          </div>
        </div>
        <div className="text-right">
          <div className="display text-lg font-bold tabular-nums">{invoice.total}</div>
          <div className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--subtle)' }}>USDC due</div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--subtle)' }}>
        <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: `color-mix(in srgb, ${style.color} 16%, transparent)`, color: style.color }}>
          {style.label}{invoice.paid?.late ? ' (late)' : ''}
        </span>
        {open && invoice.expiresAt && <span title={fullDate(invoice.expiresAt)}>Expires {relativeTime(invoice.expiresAt, now)}</span>}
        <span>Price {invoice.base}</span>
      </div>

      {invoice.paid && (
        <div className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
          From{' '}
          <a href={addressUrl(invoice.paid.from)} target="_blank" rel="noopener noreferrer" className="mono hover:underline">{shortAddress(invoice.paid.from)}</a>
          {' · '}
          <a href={txUrl(invoice.paid.hash)} target="_blank" rel="noopener noreferrer" className="mono inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--accent)' }}>
            {shortHash(invoice.paid.hash)} <ExternalLink className="size-3" />
          </a>
        </div>
      )}

      {open && (
        <>
          <div className="inner mt-3 flex items-center gap-1 py-1.5 pl-3 pr-1">
            <span className="mono min-w-0 flex-1 truncate text-xs" title={link}>{link ?? 'Preparing link…'}</span>
            <CopyButton value={link ?? ''} label="Copy checkout link" disabled={!link} />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={() => toggle('qr')} aria-expanded={panel === 'qr'} disabled={!link}>
              <QrCode className="size-4" /> QR code
            </button>
            <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={() => toggle('html')} aria-expanded={panel === 'html'} disabled={!link}>
              <Code2 className="size-4" /> Pay button
            </button>
            <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={onCancel}>
              <XCircle className="size-4" /> Cancel
            </button>
          </div>

          {panel === 'qr' && link && (
            <div className="mt-3 flex justify-center">
              <div className="rounded-2xl bg-white p-3">
                <QRCodeSVG value={link} size={176} level="M" bgColor="#ffffff" fgColor="#0d1b2f" title={`Checkout QR code for invoice ${invoice.id}`} />
              </div>
            </div>
          )}
          {panel === 'html' && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs" style={{ color: 'var(--subtle)' }}>Paste this link button into your website or email.</p>
              <div className="inner flex items-start gap-1 py-2 pl-3 pr-1">
                <code className="mono min-w-0 flex-1 break-all text-[11px] leading-relaxed" style={{ color: 'var(--ink-2)' }}>{html}</code>
                <CopyButton value={html} label="Copy HTML" />
              </div>
            </div>
          )}
        </>
      )}

      {!open && (
        <div className="mt-3 flex items-center justify-end">
          {confirmDelete ? (
            <button type="button" className="btn !min-h-9 !px-3" style={{ background: 'var(--danger)', color: '#fff' }} onClick={() => { onDelete(); toast('Invoice removed') }}>
              Confirm delete
            </button>
          ) : (
            <button type="button" className="icon-btn" onClick={() => setConfirmDelete(true)} aria-label="Delete invoice" title="Delete invoice">
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      )}
    </article>
  )
}
