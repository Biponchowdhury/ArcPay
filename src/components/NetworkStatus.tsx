import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { ARC_CHAIN_ID, ARC_RPC_URL, EXPLORER_URL, USDC_ADDRESS, addressUrl } from '@/lib/arc'
import { shortAddress } from '@/lib/format'
import { useArcNetwork, useRpcHealth } from '@/hooks/useArcNetwork'
import { useTokenCheck } from '@/hooks/useUsdc'

function Dot({ tone }: { tone: 'ok' | 'bad' | 'wait' }) {
  const color = { ok: 'var(--success)', bad: 'var(--danger)', wait: 'var(--warning)' }[tone]
  return <span className="inline-block size-2 rounded-full" style={{ background: color }} aria-hidden />
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <span style={{ color: 'var(--subtle)' }}>{label}</span>
      <span className="flex min-w-0 items-center gap-2 text-right tabular-nums">{children}</span>
    </div>
  )
}

export function NetworkStatus() {
  const { isWrongNetwork, walletChainId } = useArcNetwork()
  const rpc = useRpcHealth()
  const token = useTokenCheck()

  let rpcNode: ReactNode
  if (rpc.status === 'online') {
    rpcNode = (
      <>
        <Dot tone="ok" /> Online · block {rpc.blockNumber.toLocaleString('en-US')}
      </>
    )
  } else if (rpc.status === 'mismatch') {
    rpcNode = (
      <>
        <Dot tone="bad" /> Wrong chain ({rpc.chainId})
      </>
    )
  } else if (rpc.status === 'offline') {
    rpcNode = (
      <>
        <Dot tone="bad" /> Unreachable
      </>
    )
  } else {
    rpcNode = (
      <>
        <Dot tone="wait" /> Checking…
      </>
    )
  }

  let rpcHost = ARC_RPC_URL
  try {
    rpcHost = new URL(ARC_RPC_URL).host
  } catch {
    /* keep raw value */
  }

  return (
    <section className="card p-5" aria-label="Network status">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="label">Network status</h2>
        <a href={EXPLORER_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--accent)' }}>
          Explorer <ExternalLink className="size-3" />
        </a>
      </div>
      <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
        <Row label="Network">
          <span className="font-medium">Arc Testnet</span>
          <span className="mono text-xs" style={{ color: 'var(--subtle)' }}>{ARC_CHAIN_ID}</span>
        </Row>
        <Row label="Wallet">
          {isWrongNetwork ? (
            <>
              <Dot tone="bad" /> Wrong network{walletChainId ? ` (${walletChainId})` : ''}
            </>
          ) : (
            <>
              <Dot tone="ok" /> On Arc Testnet
            </>
          )}
        </Row>
        <Row label={`RPC · ${rpcHost}`}>{rpcNode}</Row>
        <Row label="USDC contract">
          <a href={addressUrl(USDC_ADDRESS)} target="_blank" rel="noopener noreferrer" className="mono text-xs underline underline-offset-2" style={{ color: 'var(--ink-2)' }}>
            {shortAddress(USDC_ADDRESS, 6, 4)}
          </a>
          {token.status === 'verified' ? (
            <span className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--success)' }}><Dot tone="ok" /> Verified</span>
          ) : token.status === 'checking' ? (
            <span className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--warning)' }}><Dot tone="wait" /> Checking</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--danger)' }}><Dot tone="bad" /> Blocked</span>
          )}
        </Row>
        <Row label="Gas token">USDC</Row>
      </div>
      {token.status === 'failed' && (
        <p className="mt-2 text-xs text-pretty" style={{ color: 'var(--danger)' }}>{token.reason} Sending is disabled.</p>
      )}
    </section>
  )
}
