import { useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import type { EIP1193Provider } from 'viem'
import { ArrowDownUp, CheckCircle2, CircleDashed, ExternalLink, Fuel, Loader2, RotateCw, ShieldAlert, XCircle } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { Amount, AmountError } from '@/onchain-money'
import { ARC_BRIDGE_CHAIN, describeBridgeError, PEER_CHAINS, switchWalletChain, type BridgeChainInfo, type BridgeSpeed, type Direction } from '@/lib/bridge'
import { displayUsdc } from '@/lib/format'
import { useArcNetwork } from '@/hooks/useArcNetwork'
import { useBridgeQuote, useChainUsdcBalance } from '@/hooks/useBridge'
import { useDebounced, useSwapContext } from '@/hooks/useSwap'
import { Notice, PageTitle, Skeleton } from '../ui'

const GAS_RESERVE_ARC = '0.1'

const STEP_LABELS: Record<string, string> = {
  approve: 'Approve USDC',
  burn: 'Burn on the source network',
  fetchAttestation: 'Circle attestation',
  mint: 'Mint on the destination',
}

interface StepView {
  name: string
  state: 'pending' | 'success' | 'error' | 'noop'
  txHash?: string
  explorerUrl?: string
  errorMessage?: string
}

type Phase =
  | { name: 'form' }
  | { name: 'switching' }
  | { name: 'working' }
  | { name: 'result'; state: 'pending' | 'success' | 'error'; steps: StepView[]; amount: string; from: string; to: string; retry?: () => Promise<void>; note?: string }

const safeLink = (url?: string) => (url && /^https:\/\//.test(url) ? url : undefined)

export function BridgeView({ onBack }: { onBack: () => void }) {
  const { address, chainId, connector } = useAccount()
  const queryClient = useQueryClient()
  const { switchToArc, isSwitching } = useArcNetwork()
  const ctx = useSwapContext(true)

  const [peerKey, setPeerKey] = useState(PEER_CHAINS[0]?.key)
  const [direction, setDirection] = useState<Direction>('fromArc')
  const [amount, setAmount] = useState('')
  const [speed, setSpeed] = useState<BridgeSpeed>('FAST')
  const [phase, setPhase] = useState<Phase>({ name: 'form' })

  const peer = PEER_CHAINS.find((c) => c.key === peerKey) ?? PEER_CHAINS[0]
  const from: BridgeChainInfo = direction === 'fromArc' ? ARC_BRIDGE_CHAIN : peer
  const to: BridgeChainInfo = direction === 'fromArc' ? peer : ARC_BRIDGE_CHAIN

  const fromBalance = useChainUsdcBalance(from)
  const toBalance = useChainUsdcBalance(to)

  const parsed = useMemo(() => {
    if (!amount) return { raw: undefined as bigint | undefined, error: undefined as string | undefined }
    try {
      const value = Amount.parse(amount, 6)
      return value.isPositive() ? { raw: value.raw, error: undefined } : { raw: undefined, error: 'Amount must be greater than zero.' }
    } catch (error) {
      return { raw: undefined, error: error instanceof AmountError ? 'Use up to 6 decimal places.' : 'Enter a valid amount.' }
    }
  }, [amount])

  const balance = fromBalance.data
  const insufficient = parsed.raw !== undefined && balance !== undefined && parsed.raw > balance
  const debounced = useDebounced(amount)
  const quote = useBridgeQuote({ from, to, amount: debounced, speed, enabled: parsed.raw !== undefined && !insufficient && debounced === amount && Boolean(address) })

  const setMax = () => {
    if (balance === undefined) return
    let raw = balance
    if (from.chainId === ARC_BRIDGE_CHAIN.chainId) {
      const reserve = Amount.parse(GAS_RESERVE_ARC, 6).raw
      raw = balance > reserve ? balance - reserve : 0n
    }
    setAmount(Amount.fromRaw(raw, 6).toString())
  }

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['bridge-balance'] })
    void queryClient.invalidateQueries({ queryKey: ['readContract'] })
    void queryClient.invalidateQueries({ queryKey: ['readContracts'] })
    void queryClient.invalidateQueries({ queryKey: ['history'] })
  }

  const summarise = (result: { state: 'pending' | 'success' | 'error'; steps: StepView[] }, retry?: () => Promise<void>, note?: string): Phase => ({
    name: 'result',
    state: result.state,
    steps: result.steps.map((s) => ({ name: s.name, state: s.state, txHash: s.txHash, explorerUrl: s.explorerUrl, errorMessage: s.errorMessage })),
    amount,
    from: from.label,
    to: to.label,
    retry,
    note,
  })

  const execute = async () => {
    const context = ctx.data
    if (!context || !address || parsed.raw === undefined || !quote.estimate) return
    const fromSnapshot = from
    const toSnapshot = to
    const amountSnapshot = amount
    const speedSnapshot = speed
    try {
      if (chainId !== fromSnapshot.chainId) {
        setPhase({ name: 'switching' })
        if (!connector) throw new Error('No wallet connected')
        await switchWalletChain((await connector.getProvider()) as EIP1193Provider, fromSnapshot)
      }
      setPhase({ name: 'working' })
      const result = await context.kit.bridge({
        from: { adapter: context.adapter, chain: fromSnapshot.sdk },
        to: { chain: toSnapshot.sdk, recipientAddress: address, useForwarder: true },
        amount: amountSnapshot,
        config: { transferSpeed: speedSnapshot },
      })
      const retry = async () => {
        setPhase({ name: 'working' })
        try {
          const retried = await context.kit.retryBridge(result, { from: context.adapter })
          setPhase(summarise(retried))
        } catch (error) {
          setPhase(summarise(result, undefined, describeBridgeError(error)))
        }
        refresh()
      }
      setPhase(summarise(result, result.state === 'error' ? retry : undefined))
      refresh()
    } catch (error) {
      setPhase({ name: 'result', state: 'error', steps: [], amount: amountSnapshot, from: fromSnapshot.label, to: toSnapshot.label, note: describeBridgeError(error) })
    }
  }

  const estimate = quote.estimate
  const usdcFees = estimate?.fees.filter((f) => f.amount && Number(f.amount) > 0) ?? []
  const gasFees = estimate?.gasFees.filter((g) => g.fees?.fee) ?? []

  let cta = 'Bridge USDC'
  let disabled = false
  if (parsed.raw === undefined) { cta = 'Enter an amount'; disabled = true }
  else if (insufficient) { cta = 'Insufficient USDC'; disabled = true }
  else if (quote.isQuoting || debounced !== amount) { cta = 'Getting quote…'; disabled = true }
  else if (!estimate) { cta = quote.failed ? 'Quote unavailable' : 'Getting quote…'; disabled = true }
  else if (!ctx.data) { cta = 'Loading bridge service…'; disabled = true }

  const busy = phase.name === 'switching' || phase.name === 'working'
  const needsGas = from.chainId !== ARC_BRIDGE_CHAIN.chainId

  return (
    <div className="mx-auto w-full max-w-md">
      <PageTitle title="Bridge USDC" subtitle="Move test USDC between Arc and other testnets" onBack={onBack} />

      <div className="card p-5">
        {phase.name === 'result' ? (
          <div role="status" aria-live="polite">
            <div className="flex flex-col items-center px-2 pt-2 text-center">
              {phase.state === 'success' ? <CheckCircle2 className="size-14" style={{ color: 'var(--success)' }} />
                : phase.state === 'pending' ? <Loader2 className="size-14 animate-spin" style={{ color: 'var(--accent)' }} />
                : <XCircle className="size-14" style={{ color: 'var(--danger)' }} />}
              <h2 className="display mt-4 text-2xl font-bold">{phase.state === 'success' ? 'Bridge complete' : phase.state === 'pending' ? 'Bridge in progress' : 'Bridge not completed'}</h2>
              <p className="mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--muted)' }}>
                {phase.note ?? (phase.state === 'success'
                  ? `${phase.amount} USDC moved from ${phase.from} to ${phase.to}. The mint was confirmed by Circle's forwarding service.`
                  : phase.state === 'pending'
                    ? 'The transfer was submitted but is not finished yet. Check the steps below and your balance on the destination.'
                    : 'The transfer stopped part way. If a burn went through, your USDC is safe and the transfer can be resumed.')}
              </p>
            </div>

            {phase.steps.length > 0 && (
              <ul className="mt-5 space-y-2">
                {phase.steps.map((step) => {
                  const link = safeLink(step.explorerUrl)
                  return (
                    <li key={step.name} className="inner flex items-center gap-3 p-3 text-sm">
                      {step.state === 'success' ? <CheckCircle2 className="size-5 shrink-0" style={{ color: 'var(--success)' }} />
                        : step.state === 'error' ? <XCircle className="size-5 shrink-0" style={{ color: 'var(--danger)' }} />
                        : step.state === 'pending' ? <Loader2 className="size-5 shrink-0 animate-spin" style={{ color: 'var(--accent)' }} />
                        : <CircleDashed className="size-5 shrink-0" style={{ color: 'var(--subtle)' }} />}
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{STEP_LABELS[step.name] ?? step.name}</div>
                        {step.state === 'error' && <div className="text-xs" style={{ color: 'var(--danger)' }}>Did not complete</div>}
                      </div>
                      {link && (
                        <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--accent)' }} aria-label={`View ${STEP_LABELS[step.name] ?? step.name} transaction`}>
                          View <ExternalLink className="size-3" />
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3">
              {phase.retry ? (
                <button type="button" className="btn btn-primary col-span-2" onClick={() => void phase.retry?.()}><RotateCw className="size-4" /> Resume transfer</button>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => { setPhase({ name: 'form' }); setAmount('') }}>Bridge again</button>
              {chainId !== ARC_BRIDGE_CHAIN.chainId
                ? <button type="button" className="btn btn-primary" onClick={switchToArc} disabled={isSwitching}>{isSwitching ? 'Switching…' : 'Back to Arc'}</button>
                : <button type="button" className="btn btn-primary" onClick={onBack}>Done</button>}
            </div>
          </div>
        ) : busy ? (
          <div className="flex flex-col items-center px-2 py-8 text-center" role="status" aria-live="polite">
            <Loader2 className="size-14 animate-spin" style={{ color: 'var(--accent)' }} />
            <h2 className="display mt-4 text-2xl font-bold">{phase.name === 'switching' ? `Switch to ${from.label}` : 'Bridging USDC'}</h2>
            <p className="mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--muted)' }}>
              {phase.name === 'switching'
                ? 'Approve the network switch in your wallet to continue.'
                : 'Confirm each prompt in your wallet (approve, then burn). Then Circle attests the burn and mints on the destination. Do not close this page.'}
            </p>
          </div>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl p-1" style={{ background: 'rgba(255,255,255,0.06)' }} role="tablist" aria-label="Direction">
              {(['fromArc', 'toArc'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={direction === d}
                  onClick={() => { setDirection(d); setAmount('') }}
                  className="min-h-10 rounded-xl text-sm font-semibold transition-colors"
                  style={direction === d ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { color: 'var(--muted)' }}
                >
                  {d === 'fromArc' ? 'From Arc' : 'To Arc'}
                </button>
              ))}
            </div>

            <div className="inner p-4">
              <div className="flex items-center justify-between">
                <span className="label">From</span>
                {direction === 'toArc' ? <ChainSelect value={peer.key} onChange={setPeerKey} label="Source network" /> : <span className="text-sm font-semibold">{ARC_BRIDGE_CHAIN.label}</span>}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <input
                  className="field display text-4xl font-bold tabular-nums"
                  inputMode="decimal"
                  value={amount}
                  aria-label="Amount of USDC to bridge"
                  onChange={(event) => {
                    const value = event.target.value.replace(',', '.')
                    if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
                  }}
                  placeholder="0.00"
                  autoComplete="off"
                  aria-invalid={Boolean(parsed.error || insufficient)}
                />
                <div className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5" style={{ background: 'var(--surface-strong)' }}>
                  <TokenUSDC variant="branded" size={22} /> <span className="text-sm font-semibold">USDC</span>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs" style={{ color: 'var(--subtle)' }}>
                <span>Balance</span>
                <span className="flex items-center gap-2">
                  {fromBalance.isLoading ? <Skeleton className="h-4 w-20" /> : <span className="tabular-nums">{balance !== undefined ? `${displayUsdc(balance)} USDC` : 'Unavailable'}</span>}
                  <button type="button" className="font-semibold disabled:opacity-40" style={{ color: 'var(--accent)' }} onClick={setMax} disabled={balance === undefined}>Max</button>
                </span>
              </div>
            </div>
            {(parsed.error || insufficient) && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{parsed.error ?? `You only have ${balance !== undefined ? displayUsdc(balance) : '0'} USDC on ${from.label}.`}</p>}

            <div className="relative z-10 -my-3 flex justify-center">
              <button type="button" className="icon-btn !min-h-10 !min-w-10 border" style={{ background: 'var(--surface-muted)', borderColor: 'var(--border-strong)' }} onClick={() => { setDirection(direction === 'fromArc' ? 'toArc' : 'fromArc'); setAmount('') }} aria-label="Switch bridge direction">
                <ArrowDownUp className="size-4" />
              </button>
            </div>

            <div className="inner p-4">
              <div className="flex items-center justify-between">
                <span className="label">To</span>
                {direction === 'fromArc' ? <ChainSelect value={peer.key} onChange={setPeerKey} label="Destination network" /> : <span className="text-sm font-semibold">{ARC_BRIDGE_CHAIN.label}</span>}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs" style={{ color: 'var(--subtle)' }}>
                <span>Recipient</span>
                <span>Your wallet (same address)</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs" style={{ color: 'var(--subtle)' }}>
                <span>Current balance</span>
                {toBalance.isLoading ? <Skeleton className="h-4 w-20" /> : <span className="tabular-nums">{toBalance.data !== undefined ? `${displayUsdc(toBalance.data)} USDC` : 'Unavailable'}</span>}
              </div>
            </div>

            <div className="mt-4">
              <div className="label mb-2" id="speed-label">Speed</div>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="speed-label">
                {([['FAST', 'Fast', 'About 20 seconds'], ['SLOW', 'Standard', '15 to 19 minutes']] as const).map(([value, label, hint]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={speed === value}
                    onClick={() => setSpeed(value)}
                    className="min-h-12 rounded-xl px-2 text-sm font-semibold transition-colors"
                    style={speed === value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'rgba(255,255,255,0.06)', color: 'var(--muted)', border: '1px solid var(--border)' }}
                  >
                    {label}
                    <span className="block text-[10px] font-medium opacity-80">{hint}</span>
                  </button>
                ))}
              </div>
            </div>

            {estimate && (
              <dl className="mt-4 space-y-2 text-sm">
                {usdcFees.map((fee) => (
                  <div key={fee.type} className="flex justify-between gap-3"><dt style={{ color: 'var(--subtle)' }}>{fee.type === 'forwarder' ? 'Forwarding fee' : fee.type === 'provider' ? 'Bridge fee' : 'Service fee'}</dt><dd className="tabular-nums">{fee.amount} {fee.token}</dd></div>
                ))}
                {usdcFees.length === 0 && <div className="flex justify-between gap-3"><dt style={{ color: 'var(--subtle)' }}>Bridge fees</dt><dd>None reported</dd></div>}
                {gasFees.map((gas) => (
                  <div key={`${gas.name}-${gas.blockchain}`} className="flex justify-between gap-3"><dt className="flex items-center gap-1.5" style={{ color: 'var(--subtle)' }}><Fuel className="size-3.5" /> Gas ({gas.name})</dt><dd className="tabular-nums">{gas.fees?.fee} {gas.token}</dd></div>
                ))}
              </dl>
            )}
            {quote.failed && parsed.raw !== undefined && !insufficient && <p className="mt-3 text-sm" style={{ color: 'var(--danger)' }} role="alert">Could not get a fee quote for this route and amount. Try again in a moment.</p>}

            {needsGas && (
              <div className="mt-4">
                <Notice tone="warning" icon={<ShieldAlert className="size-5" />}>
                  You need test {from.nativeSymbol} on {from.label} to pay gas for the approval and burn. Your wallet will be asked to switch to {from.label}.
                </Notice>
              </div>
            )}

            <button type="button" className="btn btn-primary mt-5 w-full" onClick={() => void execute()} disabled={disabled || !address}>{cta}</button>
            <p className="mt-3 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
              Uses Circle's cross-chain USDC transfer protocol with its forwarding service, so you do not need gas on the destination. The forwarding fee may be taken from the amount that arrives. Testnet only, and USDC here has no real value.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function ChainSelect({ value, onChange, label }: { value: string; onChange: (key: (typeof PEER_CHAINS)[number]['key']) => void; label: string }) {
  return (
    <select
      value={value}
      aria-label={label}
      onChange={(event) => onChange(event.target.value as (typeof PEER_CHAINS)[number]['key'])}
      className="min-h-9 rounded-xl px-3 text-sm font-semibold outline-none [color-scheme:dark]"
      style={{ background: 'var(--surface-strong)', color: 'var(--ink)', border: '1px solid var(--border)' }}
    >
      {PEER_CHAINS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
    </select>
  )
}

export function BridgeEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="card tile">
      <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
        <ArrowDownUp className="size-5 rotate-90" />
      </div>
      <div>
        <div className="display text-base font-semibold">Bridge</div>
        <p className="mt-0.5 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>Move USDC between Arc and other testnets.</p>
      </div>
    </button>
  )
}
