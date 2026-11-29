import { useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { isAddress, isAddressEqual, zeroAddress, type Address } from 'viem'
import { Fuel, GitFork, Plus, ShieldAlert, X } from 'lucide-react'
import { Amount, usdcToGasToken } from '@/onchain-money'
import { ARC_CHAIN_ID, USDC_ADDRESS } from '@/lib/arc'
import { displayUsdc, formatFee, shortAddress } from '@/lib/format'
import { computeSplit, MAX_RECIPIENTS, MIN_RECIPIENTS, type SplitMode, type SplitRow } from '@/lib/split'
import { useArcNetwork, useRpcHealth } from '@/hooks/useArcNetwork'
import { useGasEstimate } from '@/hooks/useGasEstimate'
import { useTokenCheck, useUsdcBalance } from '@/hooks/useUsdc'
import { Notice, PageTitle } from '../ui'
import { SplitRun, type PlanItem } from './SplitRun'

const MODES: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'percent', label: 'Percent' },
  { value: 'fixed', label: 'Fixed amounts' },
]

const newRow = (): SplitRow => ({ id: crypto.randomUUID(), address: '', value: '' })

export function SplitView({ onBack }: { onBack: () => void }) {
  const { address } = useAccount()
  const { isWrongNetwork, switchToArc, isSwitching } = useArcNetwork()
  const rpc = useRpcHealth()
  const token = useTokenCheck()
  const { data: balance } = useUsdcBalance()

  const [mode, setMode] = useState<SplitMode>('equal')
  const [total, setTotal] = useState('')
  const [rows, setRows] = useState<SplitRow[]>(() => [newRow(), newRow()])
  const [step, setStep] = useState<'form' | 'review' | 'run'>('form')
  const [showErrors, setShowErrors] = useState(false)
  const [runKey, setRunKey] = useState(0)

  const split = useMemo(() => computeSplit(mode, total, rows), [mode, total, rows])

  const addressErrors = useMemo(
    () =>
      rows.map((row, index) => {
        const value = row.address.trim()
        if (!value) return 'Enter a wallet address.'
        if (!isAddress(value)) return 'Not a valid wallet address.'
        if (value === zeroAddress) return 'You cannot send to the zero address.'
        if (isAddressEqual(value, USDC_ADDRESS)) return 'That is the USDC token contract.'
        if (address && isAddressEqual(value, address)) return 'That is your own address.'
        const duplicate = rows.findIndex((other, i) => i < index && isAddress(other.address.trim()) && isAddressEqual(other.address.trim() as Address, value))
        return duplicate >= 0 ? 'Duplicate recipient. Combine them into one row.' : undefined
      }),
    [rows, address],
  )

  const allValid = addressErrors.every((e) => !e) && !split.error && split.amounts.every((a) => a !== undefined) && Object.keys(split.rowErrors).length === 0
  const grandTotal = split.total

  // One transfer's fee estimate, multiplied by the number of recipients.
  const firstValid = rows.map((r) => r.address.trim()).find((a) => isAddress(a) && address && !isAddressEqual(a, address)) as Address | undefined
  const estimate = useGasEstimate({ from: address, to: firstValid ?? address, amount: 1n, enabled: Boolean(address) && balance !== undefined && balance > 0n })
  const totalFee = estimate.data?.fee.mul(BigInt(rows.length))

  const fundsError = useMemo(() => {
    if (!allValid || grandTotal === undefined || balance === undefined) return undefined
    if (grandTotal > balance) return `The split totals ${displayUsdc(grandTotal)} USDC but your balance is ${displayUsdc(balance)} USDC.`
    if (totalFee) {
      const spend = usdcToGasToken(ARC_CHAIN_ID, Amount.fromRaw(grandTotal, 6)).add(totalFee)
      if (!spend.lte(usdcToGasToken(ARC_CHAIN_ID, Amount.fromRaw(balance, 6)))) return 'Your balance does not cover the total plus network fees for every transfer.'
    }
    return undefined
  }, [allValid, grandTotal, balance, totalFee])

  const blocker =
    token.status === 'failed' ? token.reason
    : rpc.status === 'mismatch' ? 'The configured RPC is not serving Arc Testnet. Transfers are disabled.'
    : null
  const ready = allValid && !fundsError && !blocker && token.status === 'verified' && rpc.status === 'online' && Boolean(totalFee)

  const plan: PlanItem[] = useMemo(
    () => (allValid ? rows.map((row, i) => ({ to: row.address.trim() as Address, amount: split.amounts[i] as bigint })) : []),
    [allValid, rows, split.amounts],
  )

  const update = (id: string, patch: Partial<SplitRow>) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const remove = (id: string) => setRows((current) => (current.length > MIN_RECIPIENTS ? current.filter((r) => r.id !== id) : current))

  const review = () => {
    setShowErrors(true)
    if (ready) setStep('review')
  }

  const reset = () => {
    setRows([newRow(), newRow()])
    setTotal('')
    setShowErrors(false)
    setStep('form')
    setRunKey((k) => k + 1)
  }

  const back = step === 'form' ? onBack : step === 'review' ? () => setStep('form') : undefined

  return (
    <div className="mx-auto w-full max-w-lg">
      <PageTitle title="Payment splitter" subtitle="Pay several people in one go" onBack={back ?? onBack} />

      {isWrongNetwork && step !== 'run' && (
        <div className="mb-4">
          <Notice
            tone="warning"
            icon={<ShieldAlert className="size-5" />}
            action={<button type="button" className="btn btn-primary !min-h-9 !px-3" onClick={switchToArc} disabled={isSwitching}>{isSwitching ? 'Switching…' : 'Switch network'}</button>}
          >
            Your wallet is on another network. Switch to Arc Testnet to send.
          </Notice>
        </div>
      )}
      {blocker && <div className="mb-4"><Notice tone="danger" icon={<ShieldAlert className="size-5" />}>{blocker}</Notice></div>}

      <div className="card p-5">
        {step === 'run' ? (
          <SplitRun key={runKey} plan={plan} onBack={() => setStep('review')} onDone={onBack} />
        ) : step === 'review' ? (
          <div>
            <h2 className="label mb-3">Review split</h2>
            <ul className="inner divide-y" style={{ borderColor: 'var(--border)' }}>
              {plan.map((item, index) => (
                <li key={`${item.to}-${index}`} className="flex items-center justify-between gap-3 p-3" style={{ borderColor: 'var(--border)' }}>
                  <span className="mono min-w-0 break-all text-xs">{item.to}</span>
                  <span className="display shrink-0 text-sm font-bold tabular-nums">{displayUsdc(item.amount)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between p-3 text-sm" style={{ borderColor: 'var(--border)' }}>
                <span style={{ color: 'var(--subtle)' }}>Total</span>
                <span className="display font-bold tabular-nums">{grandTotal !== undefined ? displayUsdc(grandTotal) : ''} USDC</span>
              </li>
              <li className="flex items-center justify-between p-3 text-sm" style={{ borderColor: 'var(--border)' }}>
                <span style={{ color: 'var(--subtle)' }}>Estimated network fees ({plan.length} transfers)</span>
                <span className="tabular-nums">{totalFee ? `${formatFee(totalFee)} USDC` : '…'}</span>
              </li>
            </ul>
            <p className="mt-3 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
              You will confirm {plan.length} separate transfers in your wallet. Blockchain transfers cannot be reversed, so check every address.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" className="btn btn-ghost" onClick={() => setStep('form')}>Edit</button>
              {isWrongNetwork ? (
                <button type="button" className="btn btn-primary" onClick={switchToArc} disabled={isSwitching}>Switch network</button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => setStep('run')} disabled={!ready}>Continue</button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl p-1" style={{ background: 'rgba(255,255,255,0.06)' }} role="tablist" aria-label="Split method">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.value}
                  onClick={() => setMode(m.value)}
                  className="min-h-10 rounded-xl text-sm font-semibold transition-colors"
                  style={mode === m.value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { color: 'var(--muted)' }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {mode !== 'fixed' && (
              <>
                <label className="label" htmlFor="split-total">Total to split (USDC)</label>
                <div className="inner mt-2 p-3">
                  <input
                    id="split-total"
                    className="field display text-3xl font-bold tabular-nums"
                    inputMode="decimal"
                    value={total}
                    onChange={(e) => {
                      const value = e.target.value.replace(',', '.')
                      if (/^\d*\.?\d{0,6}$/.test(value)) setTotal(value)
                    }}
                    placeholder="0.00"
                    autoComplete="off"
                  />
                </div>
              </>
            )}

            <div className="label mt-5 mb-2">Recipients ({rows.length}/{MAX_RECIPIENTS})</div>
            <ul className="space-y-3">
              {rows.map((row, index) => {
                const addrError = showErrors || row.address ? addressErrors[index] : undefined
                const computed = split.amounts[index]
                return (
                  <li key={row.id} className="inner p-3">
                    <div className="flex items-center gap-2">
                      <input
                        className="field mono min-w-0 flex-1 text-xs"
                        value={row.address}
                        onChange={(e) => update(row.id, { address: e.target.value })}
                        placeholder="0x… wallet address"
                        aria-label={`Recipient ${index + 1} address`}
                        aria-invalid={Boolean(addrError)}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button type="button" className="icon-btn" onClick={() => remove(row.id)} disabled={rows.length <= MIN_RECIPIENTS} aria-label={`Remove recipient ${index + 1}`}>
                        <X className="size-4" />
                      </button>
                    </div>
                    {addrError && <p className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>{addrError}</p>}

                    <div className="mt-2 flex items-center justify-between gap-3 border-t pt-2" style={{ borderColor: 'var(--border)' }}>
                      {mode === 'equal' ? (
                        <span className="text-xs" style={{ color: 'var(--subtle)' }}>Equal share</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            className="field display w-24 text-lg font-bold tabular-nums"
                            inputMode="decimal"
                            value={row.value}
                            onChange={(e) => {
                              const value = e.target.value.replace(',', '.')
                              if (/^\d*\.?\d{0,6}$/.test(value)) update(row.id, { value })
                            }}
                            placeholder="0"
                            aria-label={`Recipient ${index + 1} ${mode === 'percent' ? 'percentage' : 'amount'}`}
                            autoComplete="off"
                          />
                          <span className="text-xs font-semibold" style={{ color: 'var(--subtle)' }}>{mode === 'percent' ? '%' : 'USDC'}</span>
                        </div>
                      )}
                      <span className="text-sm tabular-nums" style={{ color: computed !== undefined ? 'var(--ink-2)' : 'var(--subtle)' }}>
                        {computed !== undefined && mode !== 'fixed' ? `${displayUsdc(computed)} USDC` : ''}
                      </span>
                    </div>
                    {split.rowErrors[index] && <p className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>{split.rowErrors[index]}</p>}
                  </li>
                )
              })}
            </ul>

            <button type="button" className="btn btn-ghost mt-3 w-full" onClick={() => setRows((c) => [...c, newRow()])} disabled={rows.length >= MAX_RECIPIENTS}>
              <Plus className="size-4" /> Add recipient
            </button>

            {showErrors && split.error && <p className="mt-3 text-sm" style={{ color: 'var(--danger)' }}>{split.error}</p>}
            {(showErrors || allValid) && fundsError && <p className="mt-3 text-sm" style={{ color: 'var(--danger)' }}>{fundsError}</p>}

            <div className="mt-5 space-y-1.5 text-sm">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--subtle)' }}>Total</span>
                <span className="display font-bold tabular-nums">{grandTotal !== undefined ? `${displayUsdc(grandTotal)} USDC` : '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5" style={{ color: 'var(--subtle)' }}><Fuel className="size-4" /> Estimated fees</span>
                <span className="tabular-nums">{totalFee ? `${formatFee(totalFee)} USDC` : estimate.isError ? 'Unavailable' : '…'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--subtle)' }}>Your balance</span>
                <span className="tabular-nums">{balance !== undefined ? `${displayUsdc(balance)} USDC` : '…'}</span>
              </div>
            </div>

            <button type="button" className="btn btn-primary mt-5 w-full" onClick={review}>
              <GitFork className="size-4" /> Review split
            </button>
            <p className="mt-2 text-center text-xs" style={{ color: 'var(--subtle)' }}>Sends to {rows.length} people{address ? ` from ${shortAddress(address)}` : ''}.</p>
          </div>
        )}
      </div>

      {step === 'run' && (
        <button type="button" className="mt-3 w-full text-center text-xs underline underline-offset-2" style={{ color: 'var(--subtle)' }} onClick={reset}>
          Start over with a new split
        </button>
      )}
    </div>
  )
}

export function SplitEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="card tile">
      <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
        <GitFork className="size-5" />
      </div>
      <div>
        <div className="display text-base font-semibold">Splitter</div>
        <p className="mt-0.5 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>Split a payment between several people.</p>
      </div>
    </button>
  )
}
