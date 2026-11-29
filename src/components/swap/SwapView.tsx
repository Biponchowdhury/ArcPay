import { useMemo, useState } from 'react'
import { useAccount, usePublicClient } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDownUp, CheckCircle2, ExternalLink, Loader2, ShieldAlert, XCircle } from 'lucide-react'
import { TokenEURC, TokenUSDC } from '@web3icons/react'
import { Amount, AmountError } from '@/onchain-money'
import { ARC_CHAIN_ID, txUrl } from '@/lib/arc'
import { displayUsdc, shortHash } from '@/lib/format'
import { DEFAULT_SLIPPAGE_BPS, describeSwapError, GAS_RESERVE_USDC, otherToken, SLIPPAGE_OPTIONS, SWAP_CHAIN, type SwapToken } from '@/lib/swap'
import { useArcNetwork, useRpcHealth } from '@/hooks/useArcNetwork'
import { useDebounced, useSwapBalances, useSwapContext, useSwapQuote } from '@/hooks/useSwap'
import { Notice, PageTitle, Skeleton } from '../ui'

const TokenIcon = ({ token, size = 24 }: { token: SwapToken; size?: number }) =>
  token === 'USDC' ? <TokenUSDC variant="branded" size={size} /> : <TokenEURC variant="branded" size={size} />

type Phase =
  | { name: 'form' }
  | { name: 'wallet' }
  | { name: 'confirming'; hash: string }
  | { name: 'done'; hash: string; amountOut?: string; tokenOut: SwapToken; amountIn: string; tokenIn: SwapToken }
  | { name: 'failed'; message: string; hash?: string }

export function SwapView({ onBack }: { onBack: () => void }) {
  const { address } = useAccount()
  const queryClient = useQueryClient()
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const { isWrongNetwork, switchToArc, isSwitching } = useArcNetwork()
  const rpc = useRpcHealth()
  const { balances, eurcVerified, eurcConfigured, isLoading: balancesLoading } = useSwapBalances()

  const [tokenIn, setTokenIn] = useState<SwapToken>('USDC')
  const [amount, setAmount] = useState('')
  const [slippage, setSlippage] = useState<number>(DEFAULT_SLIPPAGE_BPS)
  const [phase, setPhase] = useState<Phase>({ name: 'form' })
  const tokenOut = otherToken(tokenIn)

  const parsed = useMemo(() => {
    if (!amount) return { raw: undefined as bigint | undefined, error: undefined as string | undefined }
    try {
      const value = Amount.parse(amount, 6)
      return value.isPositive() ? { raw: value.raw, error: undefined } : { raw: undefined, error: 'Amount must be greater than zero.' }
    } catch (error) {
      return { raw: undefined, error: error instanceof AmountError ? 'Use up to 6 decimal places.' : 'Enter a valid amount.' }
    }
  }, [amount])

  const balanceIn = balances[tokenIn]
  const insufficient = parsed.raw !== undefined && balanceIn !== undefined && parsed.raw > balanceIn
  const ready = eurcConfigured && eurcVerified && rpc.status === 'online' && !isWrongNetwork
  const debouncedAmount = useDebounced(amount)
  const quoteEnabled = ready && parsed.raw !== undefined && !insufficient && debouncedAmount === amount
  const quote = useSwapQuote({ tokenIn, tokenOut, amount: debouncedAmount, slippageBps: slippage, enabled: quoteEnabled })
  const ctx = useSwapContext(ready)

  const setMax = () => {
    if (balanceIn === undefined) return
    let raw = balanceIn
    if (tokenIn === 'USDC') {
      const reserve = Amount.parse(GAS_RESERVE_USDC, 6).raw
      raw = balanceIn > reserve ? balanceIn - reserve : 0n
    }
    setAmount(Amount.fromRaw(raw, 6).toString())
  }

  const flip = () => {
    setTokenIn(tokenOut)
    setAmount('')
  }

  const execute = async () => {
    const context = ctx.data
    if (!context || !client || parsed.raw === undefined || !quote.estimate) return
    const snapshot = { tokenIn, tokenOut, amountIn: amount }
    setPhase({ name: 'wallet' })
    try {
      const result = await context.kit.swap({
        from: { adapter: context.adapter, chain: SWAP_CHAIN },
        tokenIn,
        tokenOut,
        amountIn: amount,
        config: { slippageBps: slippage },
      })
      setPhase({ name: 'confirming', hash: result.txHash })
      const receipt = await client.waitForTransactionReceipt({ hash: result.txHash as `0x${string}`, timeout: 90_000 })
      if (receipt.status !== 'success') {
        setPhase({ name: 'failed', message: 'The swap transaction reverted onchain. No tokens were exchanged.', hash: result.txHash })
        return
      }
      setPhase({ name: 'done', hash: result.txHash, amountOut: result.amountOut, ...snapshot })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      void queryClient.invalidateQueries({ queryKey: ['readContract'] })
      void queryClient.invalidateQueries({ queryKey: ['readContracts'] })
    } catch (error) {
      setPhase({ name: 'failed', message: describeSwapError(error) })
    }
  }

  const reset = () => {
    setPhase({ name: 'form' })
    setAmount('')
  }

  const estimate = quote.estimate
  const outAmount = estimate?.estimatedOutput.amount
  const feeText = estimate?.fees?.filter((f) => f.amount).map((f) => `${f.amount} ${f.token}`).join(' + ')

  let cta = 'Swap'
  let ctaDisabled = false
  if (!eurcConfigured || (!balancesLoading && !eurcVerified)) { cta = 'EURC unavailable'; ctaDisabled = true }
  else if (parsed.raw === undefined) { cta = 'Enter an amount'; ctaDisabled = true }
  else if (insufficient) { cta = `Insufficient ${tokenIn}`; ctaDisabled = true }
  else if (quote.isQuoting || debouncedAmount !== amount) { cta = 'Getting quote…'; ctaDisabled = true }
  else if (!estimate) { cta = quote.error ? 'No quote available' : 'Getting quote…'; ctaDisabled = true }
  else if (!ctx.data) { cta = 'Loading swap service…'; ctaDisabled = true }

  const busy = phase.name === 'wallet' || phase.name === 'confirming'

  return (
    <div className="mx-auto w-full max-w-md">
      <PageTitle title="Swap" subtitle="USDC and EURC on Arc Testnet" onBack={onBack} />

      {isWrongNetwork && phase.name === 'form' && (
        <div className="mb-4">
          <Notice
            tone="warning"
            icon={<ShieldAlert className="size-5" />}
            action={<button type="button" className="btn btn-primary !min-h-9 !px-3" onClick={switchToArc} disabled={isSwitching}>{isSwitching ? 'Switching…' : 'Switch network'}</button>}
          >
            Your wallet is on another network. Switch to Arc Testnet to swap.
          </Notice>
        </div>
      )}
      {!eurcConfigured && <div className="mb-4"><Notice tone="danger" icon={<ShieldAlert className="size-5" />}>The EURC contract address is not configured, so swapping is disabled.</Notice></div>}
      {eurcConfigured && !balancesLoading && !eurcVerified && <div className="mb-4"><Notice tone="danger" icon={<ShieldAlert className="size-5" />}>The configured EURC contract did not verify as EURC with 6 decimals, so swapping is disabled.</Notice></div>}

      <div className="card p-5">
        {phase.name === 'done' ? (
          <div className="flex flex-col items-center px-2 py-6 text-center" role="status" aria-live="polite">
            <CheckCircle2 className="size-14" style={{ color: 'var(--success)' }} />
            <h2 className="display mt-4 text-2xl font-bold">Swap confirmed</h2>
            <p className="mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--muted)' }}>
              {phase.amountIn} {phase.tokenIn} was swapped{phase.amountOut ? ` for ${phase.amountOut} ${phase.tokenOut}` : ` to ${phase.tokenOut}`} on Arc Testnet.
            </p>
            <a href={txUrl(phase.hash)} target="_blank" rel="noopener noreferrer" className="mono mt-4 inline-flex items-center gap-1.5 text-xs underline underline-offset-2" style={{ color: 'var(--accent)' }}>
              {shortHash(phase.hash)} <ExternalLink className="size-3" />
            </a>
            <div className="mt-6 grid w-full grid-cols-2 gap-3">
              <button type="button" className="btn btn-ghost" onClick={reset}>Swap again</button>
              <button type="button" className="btn btn-primary" onClick={onBack}>Done</button>
            </div>
          </div>
        ) : phase.name === 'failed' ? (
          <div className="flex flex-col items-center px-2 py-6 text-center" role="alert">
            <XCircle className="size-14" style={{ color: 'var(--danger)' }} />
            <h2 className="display mt-4 text-2xl font-bold">Swap not completed</h2>
            <p className="mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--muted)' }}>{phase.message}</p>
            {phase.hash && (
              <a href={txUrl(phase.hash)} target="_blank" rel="noopener noreferrer" className="mono mt-4 inline-flex items-center gap-1.5 text-xs underline underline-offset-2" style={{ color: 'var(--accent)' }}>
                {shortHash(phase.hash)} <ExternalLink className="size-3" />
              </a>
            )}
            <button type="button" className="btn btn-primary mt-6 w-full" onClick={() => setPhase({ name: 'form' })}>Back to swap</button>
          </div>
        ) : busy ? (
          <div className="flex flex-col items-center px-2 py-8 text-center" role="status" aria-live="polite">
            <Loader2 className="size-14 animate-spin" style={{ color: 'var(--accent)' }} />
            <h2 className="display mt-4 text-2xl font-bold">{phase.name === 'wallet' ? 'Confirm in your wallet' : 'Swap pending'}</h2>
            <p className="mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--muted)' }}>
              {phase.name === 'wallet'
                ? 'Your wallet may ask you to approve the token and then confirm the swap. Nothing happens until you confirm.'
                : 'Submitted to Arc Testnet. Waiting for the network to confirm it.'}
            </p>
            {phase.name === 'confirming' && (
              <a href={txUrl(phase.hash)} target="_blank" rel="noopener noreferrer" className="mono mt-4 inline-flex items-center gap-1.5 text-xs underline underline-offset-2" style={{ color: 'var(--accent)' }}>
                {shortHash(phase.hash)} <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        ) : (
          <>
            <div className="inner p-4" style={parsed.error || insufficient ? { borderColor: 'var(--danger)' } : undefined}>
              <div className="flex items-center justify-between">
                <label className="label" htmlFor="swap-amount">You pay</label>
                <button type="button" className="text-xs font-semibold disabled:opacity-40" style={{ color: 'var(--accent)' }} onClick={setMax} disabled={balanceIn === undefined}>
                  Max
                </button>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <input
                  id="swap-amount"
                  className="field display text-4xl font-bold tabular-nums"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => {
                    const value = event.target.value.replace(',', '.')
                    if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
                  }}
                  placeholder="0.00"
                  autoComplete="off"
                  aria-invalid={Boolean(parsed.error || insufficient)}
                />
                <div className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5" style={{ background: 'var(--surface-strong)' }}>
                  <TokenIcon token={tokenIn} /> <span className="text-sm font-semibold">{tokenIn}</span>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs" style={{ color: 'var(--subtle)' }}>
                <span>Balance</span>
                {balancesLoading ? <Skeleton className="h-4 w-20" /> : <span className="tabular-nums">{balanceIn !== undefined ? `${displayUsdc(balanceIn)} ${tokenIn}` : 'Unavailable'}</span>}
              </div>
            </div>
            {(parsed.error || insufficient) && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{parsed.error ?? `You only have ${balanceIn !== undefined ? displayUsdc(balanceIn) : '0'} ${tokenIn}.`}</p>}

            <div className="relative z-10 -my-3 flex justify-center">
              <button type="button" className="icon-btn !min-h-10 !min-w-10 border" style={{ background: 'var(--surface-muted)', borderColor: 'var(--border-strong)' }} onClick={flip} aria-label="Switch swap direction">
                <ArrowDownUp className="size-4" />
              </button>
            </div>

            <div className="inner p-4">
              <div className="label">You receive (estimated)</div>
              <div className="mt-2 flex items-center gap-3">
                <div className="display min-w-0 flex-1 truncate text-4xl font-bold tabular-nums" style={{ color: outAmount ? 'var(--ink)' : 'var(--subtle)' }} aria-live="polite">
                  {quote.isQuoting ? <Skeleton className="h-10 w-32" /> : outAmount ?? '0.00'}
                </div>
                <div className="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5" style={{ background: 'var(--surface-strong)' }}>
                  <TokenIcon token={tokenOut} /> <span className="text-sm font-semibold">{tokenOut}</span>
                </div>
              </div>
              <div className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
                Balance <span className="tabular-nums">{balances[tokenOut] !== undefined ? `${displayUsdc(balances[tokenOut])} ${tokenOut}` : '—'}</span>
              </div>
            </div>

            {quote.error && parsed.raw !== undefined && !insufficient && <p className="mt-3 text-sm" style={{ color: 'var(--danger)' }} role="alert">{quote.error}</p>}

            {estimate && (
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt style={{ color: 'var(--subtle)' }}>Minimum received</dt><dd className="tabular-nums">{estimate.stopLimit.amount} {estimate.stopLimit.token}</dd></div>
                <div className="flex justify-between gap-3"><dt style={{ color: 'var(--subtle)' }}>Service fee</dt><dd className="tabular-nums">{feeText || 'None reported'}</dd></div>
                <div className="flex justify-between gap-3"><dt style={{ color: 'var(--subtle)' }}>Network fee</dt><dd>Paid in USDC</dd></div>
              </dl>
            )}

            <div className="mt-4">
              <div className="label mb-2" id="slippage-label">Slippage tolerance</div>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="slippage-label">
                {SLIPPAGE_OPTIONS.map((option) => (
                  <button
                    key={option.bps}
                    type="button"
                    role="radio"
                    aria-checked={slippage === option.bps}
                    onClick={() => setSlippage(option.bps)}
                    className="min-h-10 rounded-xl text-sm font-semibold transition-colors"
                    style={slippage === option.bps ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'rgba(255,255,255,0.06)', color: 'var(--muted)', border: '1px solid var(--border)' }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {isWrongNetwork ? (
              <button type="button" className="btn btn-primary mt-5 w-full" onClick={switchToArc} disabled={isSwitching}>{isSwitching ? 'Switching…' : 'Switch to Arc Testnet'}</button>
            ) : (
              <button type="button" className="btn btn-primary mt-5 w-full" onClick={() => void execute()} disabled={ctaDisabled || !address}>{cta}</button>
            )}

            <p className="mt-3 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
              Swaps are routed through a swap service provider (a third-party aggregator or Circle) that can vary by route, and you are subject to its terms. Quotes are estimates and can change before the swap confirms. Testnet tokens have no real value.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

export function SwapEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="card tile">
      <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
        <ArrowDownUp className="size-5" />
      </div>
      <div>
        <div className="display text-base font-semibold">Swap</div>
        <p className="mt-0.5 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>Exchange USDC and EURC.</p>
      </div>
    </button>
  )
}
