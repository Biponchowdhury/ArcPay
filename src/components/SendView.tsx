import { useEffect, useMemo, useRef, useState } from 'react'
import { useAccount, useWaitForTransactionReceipt, useWriteContract } from 'wagmi'
import { useQueryClient } from '@tanstack/react-query'
import { erc20Abi, isAddress, isAddressEqual, zeroAddress } from 'viem'
import { ArrowRight, Fuel, Loader2, ShieldAlert } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { Amount, AmountError, gasTokenToUsdc, parseAmount, usdcToGasToken } from '@/onchain-money'
import { ARC_CHAIN_ID, USDC_ADDRESS } from '@/lib/arc'
import { displayUsdc, formatFee, shortAddress } from '@/lib/format'
import { useArcNetwork, useRpcHealth } from '@/hooks/useArcNetwork'
import { useGasEstimate } from '@/hooks/useGasEstimate'
import { useTokenCheck, useUsdcBalance } from '@/hooks/useUsdc'
import { Notice, PageTitle, Skeleton } from './ui'
import { SendStatus } from './SendStatus'

type Step = 'form' | 'review' | 'status'

export function SendView({
  initialTo,
  initialAmount,
  source = 'link',
  locked = false,
  checkout,
  onConfirmed,
  onBack,
}: {
  initialTo?: string
  initialAmount?: string
  source?: 'link' | 'assistant' | 'schedule' | 'checkout'
  /** Checkout links fix the recipient and amount so the merchant can match the payment. */
  locked?: boolean
  checkout?: { memo?: string; biz?: string; inv?: string; exp?: number }
  onConfirmed?: (payment: { hash: string; to: `0x${string}`; amount: string }) => void
  onBack: () => void
}) {
  const { address } = useAccount()
  const queryClient = useQueryClient()
  const { isWrongNetwork, switchToArc, isSwitching } = useArcNetwork()
  const rpc = useRpcHealth()
  const token = useTokenCheck()
  const { data: balance, isLoading: balanceLoading, refetch: refetchBalance } = useUsdcBalance()

  const [to, setTo] = useState(initialTo ?? '')
  const [amount, setAmount] = useState(initialAmount ?? '')
  const [step, setStep] = useState<Step>('form')
  const [openedAt] = useState(() => Date.now())
  const linkExpired = Boolean(checkout?.exp && checkout.exp <= openedAt)

  const { writeContract, data: hash, isPending, error: writeError, reset: resetWrite } = useWriteContract()
  const receipt = useWaitForTransactionReceipt({ hash, chainId: ARC_CHAIN_ID })

  // ---- validation -------------------------------------------------------
  const recipientText = to.trim()
  const recipient = isAddress(recipientText) ? (recipientText) : undefined
  const recipientError = useMemo(() => {
    if (!recipientText) return null
    if (!recipient) return 'Enter a valid wallet address starting with 0x (42 characters).'
    if (recipient === zeroAddress) return 'You cannot send to the zero address.'
    if (isAddressEqual(recipient, USDC_ADDRESS)) return 'That is the USDC token contract. Funds sent there would be lost.'
    if (address && isAddressEqual(recipient, address)) return 'That is your own address. Enter a different recipient.'
    return null
  }, [recipientText, recipient, address])
  const recipientOk = Boolean(recipient) && !recipientError

  const parsed = useMemo(() => {
    if (!amount) return { value: undefined, error: null as string | null }
    try {
      return { value: parseAmount(ARC_CHAIN_ID, amount), error: null }
    } catch (error) {
      return { value: undefined, error: error instanceof AmountError ? 'Enter a valid amount with up to 6 decimal places.' : 'Enter a valid amount.' }
    }
  }, [amount])
  const amountRaw = parsed.value?.raw
  const positive = amountRaw !== undefined && amountRaw > 0n
  const withinBalance = positive && balance !== undefined && amountRaw <= balance

  // ---- fee estimate (paid in USDC on Arc) ------------------------------
  const estimate = useGasEstimate({
    from: address,
    to: recipientOk ? recipient : address,
    amount: withinBalance ? amountRaw : 1n,
    enabled: Boolean(address) && balance !== undefined && balance > 0n,
  })
  const fee = estimate.data?.fee

  const totalCheck = useMemo(() => {
    if (!withinBalance || !fee || balance === undefined || amountRaw === undefined) return null
    const spend = usdcToGasToken(ARC_CHAIN_ID, Amount.fromRaw(amountRaw, 6)).add(fee)
    const available = usdcToGasToken(ARC_CHAIN_ID, Amount.fromRaw(balance, 6))
    return { total: spend, covered: spend.lte(available) }
  }, [withinBalance, fee, balance, amountRaw])

  let amountError = parsed.error
  if (!amountError && amount && !positive) amountError = 'Amount must be greater than zero.'
  if (!amountError && positive && balance !== undefined && amountRaw > balance) amountError = 'Amount exceeds your available balance.'
  if (!amountError && totalCheck && !totalCheck.covered) amountError = 'Not enough USDC to cover the amount plus the network fee.'

  const blocker =
    linkExpired ? 'This payment link has expired. Ask the merchant for a new one.' :
    token.status === 'failed' ? token.reason
    : rpc.status === 'mismatch' ? 'The configured RPC is not serving Arc Testnet. Transfers are disabled.'
    : null
  const ready = recipientOk && positive && !amountError && Boolean(fee) && !blocker && token.status === 'verified' && rpc.status === 'online'

  const setMax = () => {
    if (balance === undefined) return
    const available = usdcToGasToken(ARC_CHAIN_ID, Amount.fromRaw(balance, 6))
    const net = fee ? available.sub(fee) : available
    setAmount(net.isPositive() ? gasTokenToUsdc(ARC_CHAIN_ID, net).toString() : '0')
  }

  // ---- after confirmation ----------------------------------------------
  const confirmed = receipt.data?.status === 'success'
  useEffect(() => {
    if (!confirmed) return
    void refetchBalance()
    void queryClient.invalidateQueries({ queryKey: ['history'] })
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['history'] }), 5000)
    return () => clearTimeout(timer)
  }, [confirmed, refetchBalance, queryClient])

  // Report a confirmed payment exactly once (used to advance recurring schedules).
  const reported = useRef(false)
  useEffect(() => {
    if (confirmed && hash && recipient && parsed.value && !reported.current) {
      reported.current = true
      onConfirmed?.({ hash, to: recipient, amount: parsed.value.toString() })
    }
  }, [confirmed, hash, recipient, parsed.value, onConfirmed])

  const submit = () => {
    if (!ready || !recipient || amountRaw === undefined || isWrongNetwork) return
    if (checkout?.exp && checkout.exp <= Date.now()) return
    reported.current = false
    resetWrite()
    setStep('status')
    writeContract({
      address: USDC_ADDRESS,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [recipient, amountRaw],
      chainId: ARC_CHAIN_ID,
    })
  }

  const reset = () => {
    reported.current = false
    resetWrite()
    setTo('')
    setAmount('')
    setStep('form')
  }

  const amountLabel = amountRaw !== undefined ? displayUsdc(amountRaw) : '0.00'

  return (
    <div className="mx-auto w-full max-w-md">
      <PageTitle title={locked ? 'Checkout' : 'Send USDC'} subtitle={locked ? 'Arc Testnet · pay with USDC' : 'Arc Testnet · direct ERC-20 transfer'} onBack={step === 'review' ? () => setStep('form') : onBack} />

      {isWrongNetwork && step !== 'status' && (
        <div className="mb-4">
          <Notice
            tone="warning"
            icon={<ShieldAlert className="size-5" />}
            action={
              <button type="button" className="btn btn-primary !min-h-9 !px-3" onClick={switchToArc} disabled={isSwitching}>
                {isSwitching ? 'Switching…' : 'Switch network'}
              </button>
            }
          >
            Your wallet is on another network. Switch to Arc Testnet to send.
          </Notice>
        </div>
      )}
      {blocker && step !== 'status' && <div className="mb-4"><Notice tone="danger" icon={<ShieldAlert className="size-5" />}>{blocker}</Notice></div>}

      <div className="card p-5">
        {step === 'status' ? (
          <SendStatus
            to={recipient ?? recipientText}
            amountLabel={amountLabel}
            hash={hash}
            walletPending={isPending}
            writeError={writeError}
            receipt={receipt.data}
            receiptError={receipt.error}
            onBackToReview={() => { resetWrite(); setStep('review') }}
            onRetry={submit}
            onDone={onBack}
            onAnother={reset}
          />
        ) : step === 'review' && recipient && amountRaw !== undefined ? (
          <div>
            <h2 className="label mb-3">Review payment</h2>
            <div className="inner divide-y p-4" style={{ borderColor: 'var(--border)' }}>
              <div className="pb-3 text-center">
                <div className="display text-4xl font-bold tabular-nums">{amountLabel}</div>
                <div className="text-sm" style={{ color: 'var(--subtle)' }}>USDC</div>
              </div>
              <ReviewRow label="To"><span className="mono break-all text-xs">{recipient}</span></ReviewRow>
              <ReviewRow label="From"><span className="mono text-xs">{address ? shortAddress(address, 8, 6) : ''}</span></ReviewRow>
              <ReviewRow label="Network">Arc Testnet</ReviewRow>
              <ReviewRow label="Estimated network fee"><span className="tabular-nums">{fee ? `${formatFee(fee)} USDC` : '…'}</span></ReviewRow>
              <ReviewRow label="Estimated total"><span className="font-semibold tabular-nums">{totalCheck ? `${formatFee(totalCheck.total)} USDC` : '…'}</span></ReviewRow>
            </div>
            <p className="mt-3 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
              Transfers on a blockchain cannot be reversed. Check the address carefully. Your wallet will ask you to confirm.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" className="btn btn-ghost" onClick={() => setStep('form')}>Edit</button>
              {isWrongNetwork ? (
                <button type="button" className="btn btn-primary" onClick={switchToArc} disabled={isSwitching}>Switch network</button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={submit} disabled={!ready}>Confirm and send</button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={(event) => { event.preventDefault(); if (ready) setStep('review') }} noValidate>
            {(locked || checkout?.memo || checkout?.exp) && (
              <div className="inner mb-4 p-4">
                <div className="label">{checkout?.biz ? `Pay ${checkout.biz}` : checkout?.inv ? 'Merchant payment' : 'Payment request'}</div>
                {checkout?.memo && <p className="display mt-1 text-lg font-semibold text-balance">{checkout.memo}</p>}
                <p className="mt-1 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
                  {checkout?.inv ? `Invoice #${checkout.inv} · ` : ''}
                  {checkout?.exp ? `Expires ${new Date(checkout.exp).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · ` : ''}
                  {checkout?.inv ? 'The amount includes a small reference code and cannot be changed. ' : locked ? 'The requester set a fixed amount. ' : ''}
                  Check the recipient address below before you pay.
                </p>
              </div>
            )}
            {!locked && !checkout?.memo && !checkout?.exp && (initialTo || initialAmount) && (
              <div className="mb-4">
                <Notice tone="info">{source === 'assistant' ? 'Prepared by the payment assistant. Check every detail before you continue.' : source === 'schedule' ? 'Recurring payment due. Check the details, then confirm in your wallet.' : 'Payment request opened from a link. Check the details before you continue.'}</Notice>
              </div>
            )}
            <label className="label" htmlFor="recipient">Recipient address</label>
            <div className="inner mt-2 p-3" style={recipientError ? { borderColor: 'var(--danger)' } : undefined}>
              <input
                id="recipient"
                className="field mono text-sm"
                value={to}
                readOnly={locked}
                onChange={(event) => setTo(event.target.value)}
                placeholder="0x…"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(recipientError)}
                aria-describedby={recipientError ? 'recipient-error' : undefined}
              />
            </div>
            {recipientError && <p id="recipient-error" className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{recipientError}</p>}

            <div className="mt-5 flex items-center justify-between">
              <label className="label" htmlFor="amount">Amount</label>
              {!locked && (
                <button type="button" className="text-xs font-semibold disabled:opacity-40" style={{ color: 'var(--accent)' }} onClick={setMax} disabled={!balance}>
                  Max
                </button>
              )}
            </div>
            <div className="inner mt-2 p-4" style={amountError ? { borderColor: 'var(--danger)' } : undefined}>
              <div className="flex items-center gap-3">
                <input
                  id="amount"
                  className="field display text-4xl font-bold tabular-nums"
                  inputMode="decimal"
                  value={amount}
                  readOnly={locked}
                  onChange={(event) => {
                    const value = event.target.value.replace(',', '.')
                    if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
                  }}
                  placeholder="0.00"
                  autoComplete="off"
                  aria-invalid={Boolean(amountError)}
                  aria-describedby="amount-help"
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  <TokenUSDC variant="branded" size={22} />
                  <span className="text-sm font-semibold">USDC</span>
                </div>
              </div>
              <div id="amount-help" className="mt-2 flex items-center justify-between text-xs" style={{ color: 'var(--subtle)' }}>
                <span>Available balance</span>
                {balanceLoading ? <Skeleton className="h-4 w-20" /> : <span className="tabular-nums">{balance !== undefined ? `${displayUsdc(balance)} USDC` : 'Unavailable'}</span>}
              </div>
            </div>
            {amountError && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{amountError}</p>}

            <div className="mt-4 flex items-center justify-between rounded-2xl px-1 text-sm">
              <span className="flex items-center gap-1.5" style={{ color: 'var(--subtle)' }}><Fuel className="size-4" /> Estimated network fee</span>
              {fee ? (
                <span className="tabular-nums">{formatFee(fee)} USDC</span>
              ) : estimate.isFetching ? (
                <Loader2 className="size-4 animate-spin" style={{ color: 'var(--subtle)' }} />
              ) : estimate.isError ? (
                <span style={{ color: 'var(--warning)' }}>Unavailable</span>
              ) : (
                <span style={{ color: 'var(--subtle)' }}>Needs balance</span>
              )}
            </div>
            <p className="mt-1 px-1 text-xs text-pretty" style={{ color: 'var(--subtle)' }}>
              Fees on Arc are paid in USDC from the same balance. The final fee is set by the network.
            </p>

            {isWrongNetwork ? (
              <button type="button" className="btn btn-primary mt-6 w-full" onClick={switchToArc} disabled={isSwitching}>
                {isSwitching ? 'Switching…' : 'Switch to Arc Testnet'}
              </button>
            ) : (
              <button type="submit" className="btn btn-primary mt-6 w-full" disabled={!ready}>
                {token.status === 'checking' ? 'Verifying USDC contract…' : locked ? 'Review and pay' : 'Review payment'} <ArrowRight className="size-4" />
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  )
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 text-sm">
      <span className="shrink-0" style={{ color: 'var(--subtle)' }}>{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  )
}
