import { useCallback, useEffect, useRef, useState } from 'react'
import { useWriteContract, usePublicClient } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { erc20Abi, type Address } from 'viem'
import { CheckCircle2, CircleDashed, ExternalLink, Loader2, RotateCw, XCircle } from 'lucide-react'
import { ARC_CHAIN_ID, USDC_ADDRESS, txUrl } from '@/lib/arc'
import { parseTxError } from '@/lib/errors'
import { displayUsdc, shortAddress, shortHash } from '@/lib/format'
import { Notice } from '../ui'

export interface PlanItem {
  to: Address
  amount: bigint
}

type RowState =
  | { state: 'idle' }
  | { state: 'wallet' }
  | { state: 'confirming'; hash: `0x${string}` }
  | { state: 'success'; hash: `0x${string}` }
  | { state: 'failed'; message: string; hash?: `0x${string}` }
  | { state: 'cancelled'; message: string }
  | { state: 'unconfirmed'; hash: `0x${string}` }

/**
 * Sends the planned transfers one at a time. Every transfer is a separate wallet confirmation,
 * the run stops at the first problem, and a transfer that already succeeded is never repeated.
 */
export function SplitRun({ plan, onBack, onDone }: { plan: PlanItem[]; onBack: () => void; onDone: () => void }) {
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const queryClient = useQueryClient()
  const { writeContractAsync } = useWriteContract()
  const [rows, setRows] = useState<RowState[]>(() => plan.map(() => ({ state: 'idle' })))
  const [running, setRunning] = useState(false)
  const rowsRef = useRef(rows)
  const stop = useRef(false)

  const patch = useCallback((index: number, next: RowState) => {
    setRows((current) => {
      const copy = [...current]
      copy[index] = next
      rowsRef.current = copy
      return copy
    })
  }, [])

  // Leaving the screen stops the run after the transfer in progress; nothing is sent in the background.
  useEffect(() => {
    stop.current = false
    return () => { stop.current = true }
  }, [])

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['history'] })
    void queryClient.invalidateQueries({ queryKey: ['readContract'] })
  }, [queryClient])

  const waitFor = useCallback(
    async (hash: `0x${string}`) => {
      if (!client) throw new Error('No RPC client')
      return client.waitForTransactionReceipt({ hash, timeout: 90_000 })
    },
    [client],
  )

  const run = useCallback(async () => {
    setRunning(true)
    for (let index = 0; index < plan.length; index++) {
      if (stop.current) break
      const current = rowsRef.current[index]
      if (current.state === 'success' || current.state === 'unconfirmed') continue

      patch(index, { state: 'wallet' })
      let hash: `0x${string}` | undefined
      try {
        hash = await writeContractAsync({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'transfer',
          args: [plan[index].to, plan[index].amount],
          chainId: ARC_CHAIN_ID,
        })
        if (stop.current) break
        patch(index, { state: 'confirming', hash })
        const receipt = await waitFor(hash)
        if (receipt.status !== 'success') {
          patch(index, { state: 'failed', message: 'The transaction reverted onchain. No USDC moved for this recipient.', hash })
          break
        }
        patch(index, { state: 'success', hash })
      } catch (error) {
        const parsed = parseTxError(error)
        if (hash && parsed.kind !== 'rejected') {
          patch(index, { state: 'unconfirmed', hash })
        } else if (parsed.kind === 'rejected') {
          patch(index, { state: 'cancelled', message: parsed.message })
        } else {
          patch(index, { state: 'failed', message: parsed.message })
        }
        break
      }
    }
    setRunning(false)
    refresh()
  }, [plan, patch, writeContractAsync, waitFor, refresh])

  const recheck = async (index: number, hash: `0x${string}`) => {
    patch(index, { state: 'confirming', hash })
    try {
      const receipt = await waitFor(hash)
      patch(index, receipt.status === 'success' ? { state: 'success', hash } : { state: 'failed', message: 'The transaction reverted onchain.', hash })
      refresh()
    } catch {
      patch(index, { state: 'unconfirmed', hash })
    }
  }

  const sent = rows.filter((r) => r.state === 'success').length
  const allDone = sent === plan.length
  const started = rows.some((r) => r.state !== 'idle')
  const total = plan.reduce((sum, item) => sum + item.amount, 0n)
  const blockedByUnconfirmed = rows.some((r) => r.state === 'unconfirmed')

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="label">{allDone ? 'Split complete' : started ? 'Sending' : 'Ready to send'}</h2>
        <span className="text-sm font-semibold tabular-nums">{sent} of {plan.length} sent</span>
      </div>

      <div className="mb-4 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }} role="progressbar" aria-valuemin={0} aria-valuemax={plan.length} aria-valuenow={sent} aria-label="Transfers confirmed">
        <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${(sent / plan.length) * 100}%`, background: allDone ? 'var(--success)' : 'var(--accent)' }} />
      </div>

      <ul className="space-y-2">
        {plan.map((item, index) => {
          const row = rows[index]
          return (
            <li key={`${item.to}-${index}`} className="inner flex items-start gap-3 p-3">
              <div className="mt-0.5 shrink-0">
                {row.state === 'success' ? <CheckCircle2 className="size-5" style={{ color: 'var(--success)' }} />
                  : row.state === 'failed' || row.state === 'cancelled' ? <XCircle className="size-5" style={{ color: row.state === 'failed' ? 'var(--danger)' : 'var(--warning)' }} />
                  : row.state === 'wallet' || row.state === 'confirming' ? <Loader2 className="size-5 animate-spin" style={{ color: 'var(--accent)' }} />
                  : row.state === 'unconfirmed' ? <XCircle className="size-5" style={{ color: 'var(--warning)' }} />
                  : <CircleDashed className="size-5" style={{ color: 'var(--subtle)' }} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="mono truncate text-xs" title={item.to}>{shortAddress(item.to, 8, 6)}</span>
                  <span className="display shrink-0 text-sm font-bold tabular-nums">{displayUsdc(item.amount)} USDC</span>
                </div>
                <div className="mt-0.5 text-xs text-pretty" style={{ color: 'var(--subtle)' }} aria-live="polite">
                  {row.state === 'idle' && 'Waiting'}
                  {row.state === 'wallet' && 'Confirm this transfer in your wallet'}
                  {row.state === 'confirming' && 'Pending confirmation on Arc Testnet'}
                  {row.state === 'success' && 'Confirmed'}
                  {row.state === 'failed' && <span style={{ color: 'var(--danger)' }}>{row.message}</span>}
                  {row.state === 'cancelled' && <span style={{ color: 'var(--warning)' }}>{row.message}</span>}
                  {row.state === 'unconfirmed' && <span style={{ color: 'var(--warning)' }}>Submitted, but the RPC did not report the result. Check the status before sending again.</span>}
                </div>
                {'hash' in row && row.hash && (
                  <a href={txUrl(row.hash)} target="_blank" rel="noopener noreferrer" className="mono mt-1 inline-flex items-center gap-1 text-xs hover:underline" style={{ color: 'var(--accent)' }}>
                    {shortHash(row.hash)} <ExternalLink className="size-3" />
                  </a>
                )}
                {row.state === 'unconfirmed' && (
                  <button type="button" className="btn btn-ghost mt-2 !min-h-8 !px-3 !text-xs" onClick={() => void recheck(index, row.hash)}>
                    <RotateCw className="size-3.5" /> Check again
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {allDone && (
        <div className="mt-4">
          <Notice tone="success" icon={<CheckCircle2 className="size-5" />}>
            All {plan.length} payments confirmed. {displayUsdc(total)} USDC was sent in total.
          </Notice>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3">
        {allDone ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={onBack}>New split</button>
            <button type="button" className="btn btn-primary" onClick={onDone}>Done</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" onClick={onBack} disabled={running || sent > 0} title={sent > 0 ? 'Some payments were already sent, so the split cannot be edited' : undefined}>{started ? 'Edit split' : 'Back'}</button>
            <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={running || blockedByUnconfirmed}>
              {running ? <><Loader2 className="size-4 animate-spin" /> Sending…</> : started ? 'Resume remaining' : `Send ${plan.length} payments`}
            </button>
          </>
        )}
      </div>
      {blockedByUnconfirmed && !running && (
        <p className="mt-2 text-xs text-pretty" style={{ color: 'var(--warning)' }}>Check the unconfirmed transfer first so it is not paid twice.</p>
      )}
      {!allDone && (
        <p className="mt-3 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
          Each recipient is a separate transaction that you confirm in your wallet. They are not atomic, so if one fails the others already sent stay sent.
        </p>
      )}
    </div>
  )
}
