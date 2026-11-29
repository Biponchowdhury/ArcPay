import { useAccount } from 'wagmi'
import { ArrowDownLeft, ArrowUpRight, RefreshCw } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { displayUsdc, shortAddress } from '@/lib/format'
import { FAUCET_URL } from '@/lib/arc'
import { useUsdcBalance } from '@/hooks/useUsdc'
import { CopyButton, Skeleton } from './ui'

export function BalanceCard({ onSend, onReceive }: { onSend: () => void; onReceive: () => void }) {
  const { address } = useAccount()
  const { data: balance, isLoading, isError, refetch, isFetching } = useUsdcBalance()

  return (
    <section className="card p-6" aria-label="USDC balance">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TokenUSDC variant="branded" size={22} />
          <span className="label">USDC balance</span>
        </div>
        <button type="button" className="icon-btn" onClick={() => void refetch()} aria-label="Refresh balance" title="Refresh balance">
          <RefreshCw className={`size-4 ${isFetching ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {isLoading ? (
        <Skeleton className="h-12 w-48" />
      ) : isError || balance === undefined ? (
        <div>
          <p className="display text-3xl font-bold" style={{ color: 'var(--subtle)' }}>Unavailable</p>
          <p className="mt-1 text-sm" style={{ color: 'var(--danger)' }}>Could not read your balance from the RPC.</p>
        </div>
      ) : (
        <div className="flex items-baseline gap-2">
          <span className="display text-5xl font-bold tabular-nums">{displayUsdc(balance)}</span>
          <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>USDC</span>
        </div>
      )}

      <div className="mt-2 flex items-center gap-1">
        <span className="mono text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>{address ? shortAddress(address, 8, 6) : ''}</span>
        {address && <CopyButton value={address} label="Copy wallet address" />}
      </div>

      {balance === 0n && (
        <p className="mt-3 text-sm text-pretty" style={{ color: 'var(--muted)' }}>
          Your balance is empty. Get free test USDC from the{' '}
          <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: 'var(--accent)' }}>
            Circle faucet
          </a>
          {' '}(choose Arc Testnet). It is also used for network fees.
        </p>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-primary" onClick={onSend}>
          <ArrowUpRight className="size-4" /> Send
        </button>
        <button type="button" className="btn btn-ghost" onClick={onReceive}>
          <ArrowDownLeft className="size-4" /> Receive
        </button>
      </div>
    </section>
  )
}
