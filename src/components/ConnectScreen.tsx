import { ConnectKitButton } from 'connectkit'
import { Link2, QrCode, ShieldCheck, Wallet } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { shortAddress } from '@/lib/format'
import { Notice } from './ui'

const FEATURES = [
  { icon: ShieldCheck, title: 'Non-custodial', body: 'Your keys stay in your wallet. Every payment needs your confirmation.' },
  { icon: QrCode, title: 'QR payment requests', body: 'Share your address or a prefilled request link.' },
  { icon: Link2, title: 'Real history', body: 'Transfers come from Arc Testnet, with explorer links.' },
]

export function ConnectScreen({ request }: { request?: { to: string; amount?: string } }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl items-center gap-8 px-4 py-8 lg:grid-cols-2 lg:py-16">
      <div>
        <div className="mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
          <TokenUSDC variant="branded" size={16} /> Arc Testnet only
        </div>
        <h1 className="display text-4xl font-bold text-balance sm:text-5xl">Send and receive USDC in seconds.</h1>
        <p className="mt-4 max-w-md text-pretty" style={{ color: 'var(--muted)' }}>
          Connect MetaMask or any EVM wallet to check your test USDC balance, send payments, and share a QR code to get paid.
        </p>
        {request && (
          <div className="mt-6 max-w-md">
            <Notice tone="info">
              Payment request for {request.amount ? `${request.amount} USDC to ` : ''}
              <span className="mono">{shortAddress(request.to)}</span>. Connect your wallet to review and pay.
            </Notice>
          </div>
        )}
        <div className="mt-8">
          <ConnectKitButton.Custom>
            {({ show, isConnecting }) => (
              <button type="button" className="btn btn-primary !min-h-12 !px-6" onClick={show} disabled={isConnecting}>
                <Wallet className="size-4" /> {isConnecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </ConnectKitButton.Custom>
        </div>
      </div>

      <ul className="space-y-3">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <li key={title} className="card flex items-start gap-4 p-5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
              <Icon className="size-5" />
            </div>
            <div>
              <h2 className="display text-base font-semibold">{title}</h2>
              <p className="mt-0.5 text-sm text-pretty" style={{ color: 'var(--subtle)' }}>{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
