import { CheckCircle2, ExternalLink, Loader2, Undo2, XCircle } from 'lucide-react'
import type { TransactionReceipt } from 'viem'
import { parseTxError } from '@/lib/errors'
import { txUrl } from '@/lib/arc'
import { shortAddress, shortHash } from '@/lib/format'

interface Props {
  to: string
  amountLabel: string
  hash?: `0x${string}`
  walletPending: boolean
  writeError: Error | null
  receipt?: TransactionReceipt
  receiptError: Error | null
  onBackToReview: () => void
  onRetry: () => void
  onDone: () => void
  onAnother: () => void
}

function Shell({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-2 py-6 text-center" role="status" aria-live="polite">
      {icon}
      <h2 className="display mt-4 text-2xl font-bold text-balance">{title}</h2>
      <p className="mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--muted)' }}>{body}</p>
      {children}
    </div>
  )
}

function ExplorerLink({ hash }: { hash: string }) {
  return (
    <a href={txUrl(hash)} target="_blank" rel="noopener noreferrer" className="mono mt-4 inline-flex items-center gap-1.5 text-xs underline underline-offset-2" style={{ color: 'var(--accent)' }}>
      {shortHash(hash)} <ExternalLink className="size-3" />
    </a>
  )
}

/** Renders only states reported by the wallet and the chain. Success appears after a confirmed, successful receipt. */
export function SendStatus(props: Props) {
  const { hash, receipt } = props

  if (props.writeError) {
    const parsed = parseTxError(props.writeError)
    const cancelled = parsed.kind === 'rejected'
    return (
      <Shell
        icon={<XCircle className="size-14" style={{ color: cancelled ? 'var(--warning)' : 'var(--danger)' }} />}
        title={cancelled ? 'Request cancelled' : 'Payment not sent'}
        body={parsed.message}
      >
        <div className="mt-6 grid w-full grid-cols-2 gap-3">
          <button type="button" className="btn btn-ghost" onClick={props.onBackToReview}><Undo2 className="size-4" /> Edit</button>
          <button type="button" className="btn btn-primary" onClick={props.onRetry}>Try again</button>
        </div>
      </Shell>
    )
  }

  if (!hash) {
    return (
      <Shell
        icon={<Loader2 className="size-14 animate-spin" style={{ color: 'var(--accent)' }} />}
        title="Confirm in your wallet"
        body={`Approve the transfer of ${props.amountLabel} USDC to ${shortAddress(props.to)} in your wallet. Nothing is sent until you confirm.`}
      />
    )
  }

  if (receipt?.status === 'success') {
    return (
      <Shell
        icon={<CheckCircle2 className="size-14" style={{ color: 'var(--success)' }} />}
        title="Payment confirmed"
        body={`${props.amountLabel} USDC was sent to ${shortAddress(props.to)} and confirmed on Arc Testnet.`}
      >
        <ExplorerLink hash={hash} />
        <div className="mt-6 grid w-full grid-cols-2 gap-3">
          <button type="button" className="btn btn-ghost" onClick={props.onAnother}>Send another</button>
          <button type="button" className="btn btn-primary" onClick={props.onDone}>Done</button>
        </div>
      </Shell>
    )
  }

  if (receipt?.status === 'reverted') {
    return (
      <Shell
        icon={<XCircle className="size-14" style={{ color: 'var(--danger)' }} />}
        title="Transaction failed"
        body="The transaction was included onchain but reverted, so no USDC was transferred. A network fee may still have been charged."
      >
        <ExplorerLink hash={hash} />
        <div className="mt-6 grid w-full grid-cols-2 gap-3">
          <button type="button" className="btn btn-ghost" onClick={props.onBackToReview}><Undo2 className="size-4" /> Edit</button>
          <button type="button" className="btn btn-primary" onClick={props.onRetry}>Try again</button>
        </div>
      </Shell>
    )
  }

  if (props.receiptError) {
    return (
      <Shell
        icon={<XCircle className="size-14" style={{ color: 'var(--warning)' }} />}
        title="Could not confirm status"
        body="Your transaction was submitted, but the RPC did not return a result. Check the explorer for the final status before sending again."
      >
        <ExplorerLink hash={hash} />
        <button type="button" className="btn btn-ghost mt-6 w-full" onClick={props.onDone}>Back to dashboard</button>
      </Shell>
    )
  }

  return (
    <Shell
      icon={<Loader2 className="size-14 animate-spin" style={{ color: 'var(--accent)' }} />}
      title="Transaction pending"
      body="Submitted to Arc Testnet. Waiting for the network to confirm it."
    >
      <ExplorerLink hash={hash} />
    </Shell>
  )
}
