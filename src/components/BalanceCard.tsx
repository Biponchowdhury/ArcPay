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
    <section className="card-hero p-6 sm:p-7" aria-label="USDC balance">
      <div className="relative flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TokenUSDC variant="branded" size={24} />
          <span className="label">Total balance</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="chip">
            <span className="inline-block size-1.5 rounded-full" style={{ background: 'var(--success)' }} aria-hidden />
            Arc Testnet
          </span>
          <button type="button" className="icon-btn" onClick={() => void refetch()} aria-label="Refresh balance" title="Refresh balance">
            <RefreshCw className={`size-4 ${isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="relative mt-6">
        {isLoading ? (
          <Skeleton className="h-14 w-56" />
        ) : isError || balance === undefined ? (
          <div>
            <p className="display text-4xl font-bold" style={{ color: 'var(--subtle)' }}>Unavailable</p>
            <p className="mt-1 text-sm" style={{ color: 'var(--danger)' }}>Could not read your balance from the RPC.</p>
          </div>
        ) : (
          <div className="flex items-baseline gap-2">
            <span className="display text-5xl font-bold tabular-nums sm:text-6xl">{displayUsdc(balance)}</span>
            <span className="text-lg font-semibold" style={{ color: 'var(--subtle)' }}>USDC</span>
          </div>
        )}

        <div className="mt-3 inline-flex items-center gap-1 rounded-full py-0.5 pl-3 pr-1" style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid var(--border)' }}>
          <span className="mono text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>{address ? shortAddress(address, 8, 6) : ''}</span>
          {address && <CopyButton value={address} label="Copy wallet address" />}
        </div>
      </div>

      {balance === 0n && (
        <p className="relative mt-4 rounded-2xl px-4 py-3 text-sm text-pretty" style={{ background: 'rgba(242,200,121,0.1)', border: '1px solid rgba(242,200,121,0.3)', color: 'var(--ink-2)' }}>
          Your balance is empty. Get free test USDC from the{' '}
          <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2" style={{ color: 'var(--accent)' }}>
            Circle faucet
          </a>
          {' '}(choose Arc Testnet). It also pays network fees.
        </p>
      )}

      <div className="relative mt-7 grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-primary !min-h-[52px] !text-base" onClick={onSend}>
          <ArrowUpRight className="size-5" /> Send
        </button>
        <button type="button" className="btn btn-ghost !min-h-[52px] !text-base" onClick={onReceive}>
          <ArrowDownLeft className="size-5" /> Receive
        </button>
      </div>
    </section>
  )
}
