import { ConnectKitButton } from 'connectkit'
import { useAccount, useDisconnect } from 'wagmi'
import { LogOut, Wallet } from 'lucide-react'
import { shortAddress } from '@/lib/format'
import { CopyButton } from './ui'
import { TopNav, type NavView } from './NavTabs'

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-9 items-center justify-center rounded-xl" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 17 12 5l7 12" />
          <path d="M8.5 13.5h7" />
        </svg>
      </div>
      <span className="display text-lg font-bold">ArcPay</span>
      <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
        Testnet
      </span>
    </div>
  )
}

export function Header({ view, onNavigate }: { view: string; onNavigate: (view: NavView) => void }) {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()

  return (
    <header className="app-header">
    <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
      <button type="button" onClick={() => onNavigate('dashboard')} aria-label="ArcPay home" className="rounded-xl text-left">
        <Logo />
      </button>

      {isConnected && address && <TopNav view={view} onNavigate={onNavigate} />}

      {isConnected && address ? (
        <div className="flex items-center gap-1">
          <div className="inner hidden items-center gap-1 py-0.5 pl-3 pr-1 sm:flex">
            <span className="mono text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>{shortAddress(address)}</span>
            <CopyButton value={address} label="Copy wallet address" />
          </div>
          <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={() => disconnect()} aria-label="Disconnect wallet">
            <LogOut className="size-4" />
            <span className="hidden sm:inline">Disconnect</span>
          </button>
        </div>
      ) : (
        <ConnectKitButton.Custom>
          {({ show, isConnecting }) => (
            <button type="button" className="btn btn-primary !min-h-10" onClick={show} disabled={isConnecting}>
              <Wallet className="size-4" />
              {isConnecting ? 'Connecting…' : 'Connect wallet'}
            </button>
          )}
        </ConnectKitButton.Custom>
      )}
    </div>
    </header>
  )
}
