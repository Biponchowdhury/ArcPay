import { useEffect, useState } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ArrowRight, CalendarClock, Link2, QrCode, ShieldCheck, Sparkles, Wallet } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { shortAddress } from '@/lib/format'
import { metaMaskDeepLink } from '@/lib/paylink'
import { getShareBase } from '@/lib/share'
import { Notice } from './ui'

const FEATURES = [
  { icon: ShieldCheck, title: 'Non-custodial', body: 'Your keys stay in your wallet. Every payment needs your confirmation.' },
  { icon: QrCode, title: 'QR payment requests', body: 'Share your address or a prefilled request link.' },
  { icon: Link2, title: 'Real history', body: 'Transfers come straight from Arc Testnet, with explorer links.' },
  { icon: CalendarClock, title: 'Recurring reminders', body: 'Schedule regular payments and confirm each one in a tap.' },
]

const isMobileWithoutWallet = () =>
  typeof window !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !(window as { ethereum?: unknown }).ethereum

export function ConnectScreen({ request }: { request?: { to: string; amount?: string; memo?: string } }) {
  const [appLink, setAppLink] = useState<string>()
  const needsWalletApp = Boolean(request) && isMobileWithoutWallet()

  // On a phone without a wallet in the browser, offer to reopen this same payment link in MetaMask.
  useEffect(() => {
    if (!needsWalletApp) return
    let live = true
    void getShareBase().then((base) => live && setAppLink(metaMaskDeepLink(`${base}/${window.location.search}`)))
    return () => { live = false }
  }, [needsWalletApp])

  return (
    <div className="mx-auto grid w-full max-w-5xl items-center gap-10 py-6 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:py-14">
      <div>
        <div className="chip !px-3 !py-1.5">
          <TokenUSDC variant="branded" size={16} /> Arc Testnet only
        </div>
        <h1 className="display mt-5 text-4xl font-bold leading-[1.05] text-balance sm:text-6xl">
          Send and receive <span style={{ color: 'var(--accent)' }}>USDC</span> in seconds.
        </h1>
        <p className="mt-5 max-w-md text-lg text-pretty" style={{ color: 'var(--muted)' }}>
          Connect MetaMask or any EVM wallet to see your test USDC balance, pay anyone, and share a QR code to get paid.
        </p>

        {request && (
          <div className="mt-6 max-w-md">
            <Notice tone="info">
              Payment request for {request.amount ? `${request.amount} USDC to ` : ''}
              <span className="mono">{shortAddress(request.to)}</span>
              {request.memo ? ` for "${request.memo}"` : ''}. Connect your wallet to review and pay.
            </Notice>
            {appLink && (
              <a href={appLink} className="btn btn-ghost mt-3 w-full">Open in the MetaMask app</a>
            )}
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <ConnectKitButton.Custom>
            {({ show, isConnecting }) => (
              <button type="button" className="btn btn-primary !min-h-[52px] !px-7 !text-base" onClick={show} disabled={isConnecting}>
                <Wallet className="size-5" /> {isConnecting ? 'Connecting…' : 'Connect wallet'} <ArrowRight className="size-4" />
              </button>
            )}
          </ConnectKitButton.Custom>
          <span className="flex items-center gap-1.5 text-sm" style={{ color: 'var(--subtle)' }}>
            <Sparkles className="size-4" /> No sign-up. No private keys.
          </span>
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <li key={title} className="card p-5">
            <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
              <Icon className="size-5" />
            </div>
            <h2 className="display mt-4 text-base font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-pretty" style={{ color: 'var(--subtle)' }}>{body}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
