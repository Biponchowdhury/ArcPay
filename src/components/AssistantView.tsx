import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAccount } from 'wagmi'
import { isAddress, isAddressEqual, zeroAddress } from 'viem'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, ExternalLink, Send, Sparkles } from 'lucide-react'
import { Amount, gasTokenToUsdc, usdcToGasToken } from '@/onchain-money'
import { ARC_CHAIN_ID, FAUCET_URL, USDC_ADDRESS, addressUrl, txUrl } from '@/lib/arc'
import { parseIntent, type Intent } from '@/lib/assistant'
import { displayUsdc, formatFee, relativeTime, shortAddress } from '@/lib/format'
import { useActivity } from '@/hooks/useActivity'
import type { HistoryItem } from '@/hooks/useHistory'
import { useRpcHealth } from '@/hooks/useArcNetwork'
import { useGasEstimate } from '@/hooks/useGasEstimate'
import { useTokenCheck, useUsdcBalance } from '@/hooks/useUsdc'
import { PageTitle } from './ui'

type Action =
  | { kind: 'send'; to?: string; amount?: string }
  | { kind: 'request'; amount?: string }
  | { kind: 'activity' }

interface Msg {
  id: number
  role: 'user' | 'assistant'
  text: string
  action?: Action & { label: string }
  txs?: HistoryItem[]
}

interface Pending {
  to?: string
  amount?: string
}

const SUGGESTIONS = [
  "What's my balance?",
  'Show my last 5 transactions',
  'How much have I sent?',
  'Request 10 USDC',
  'What are the network fees?',
]

const WELCOME =
  'Hi, I am your payment assistant. Ask me about your balance, history or fees, or tell me what to do, for example "send 5 USDC to 0x…". I prepare payments for you, but nothing is sent until you review it and confirm in your wallet.'

export function AssistantView({
  onBack,
  onSend,
  onRequest,
  onActivity,
}: {
  onBack: () => void
  onSend: (to?: string, amount?: string) => void
  onRequest: (amount?: string) => void
  onActivity: () => void
}) {
  const { address } = useAccount()
  const { data: balance, isLoading: balanceLoading } = useUsdcBalance()
  const activity = useActivity(address)
  const rpc = useRpcHealth()
  const token = useTokenCheck()
  const estimate = useGasEstimate({ from: address, to: address, amount: 1n, enabled: Boolean(address) && balance !== undefined && balance > 0n })

  const nextId = useRef(1)
  const scroller = useRef<HTMLDivElement>(null)
  const [input, setInput] = useState('')
  const [pending, setPending] = useState<Pending>({})
  const [messages, setMessages] = useState<Msg[]>([{ id: 0, role: 'assistant', text: WELCOME }])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [messages.length])

  const reply = (text: string, extra?: Partial<Msg>): Msg => ({ id: nextId.current++, role: 'assistant', text, ...extra })

  const answer = (intent: Intent): Msg => {
    switch (intent.type) {
      case 'balance':
        if (balanceLoading) return reply('I am still reading your balance from Arc Testnet. Ask again in a moment.')
        if (balance === undefined) return reply('I could not read your balance from the RPC right now. Please try again.')
        return reply(
          balance === 0n
            ? 'Your USDC balance is 0.00. You need test USDC to send, and fees are paid in USDC too. Use the Circle faucet and choose Arc Testnet.'
            : `Your balance is ${displayUsdc(balance)} USDC on Arc Testnet. The same USDC also pays network fees.`,
        )
      case 'history': {
        if (activity.isLoading) return reply('I am still loading your transactions. Ask again in a moment.')
        if (activity.isError) return reply('I could not load your transactions from the explorer right now.')
        const txs = activity.items.slice(0, intent.count)
        if (!txs.length) return reply('You have no USDC transactions on Arc Testnet yet.')
        return reply(`Here are your ${txs.length === 1 ? 'latest transaction' : `${txs.length} latest transactions`}.`, {
          txs,
          action: { kind: 'activity', label: 'Open all transactions' },
        })
      }
      case 'totals': {
        if (activity.isLoading) return reply('I am still loading your transactions. Ask again in a moment.')
        const confirmed = activity.items.filter((item) => item.status === 'confirmed')
        if (!confirmed.length) return reply('You have no confirmed USDC transfers yet.')
        const sum = (direction: 'sent' | 'received') =>
          confirmed.filter((item) => item.direction === direction).reduce((total, item) => total + item.amount, 0n)
        const scope = activity.hasNextPage ? `your ${confirmed.length} most recent transfers` : `all ${confirmed.length} of your transfers`
        const parts: string[] = []
        if (intent.direction !== 'received') parts.push(`sent ${displayUsdc(sum('sent'))} USDC`)
        if (intent.direction !== 'sent') parts.push(`received ${displayUsdc(sum('received'))} USDC`)
        return reply(`Across ${scope}, you ${parts.join(' and ')}.`)
      }
      case 'fee': {
        const fee = estimate.data?.fee
        if (!fee) return reply(estimate.isError || !balance ? 'I can estimate the fee once your wallet holds some USDC. Fees on Arc are paid in USDC.' : 'I am still estimating the fee. Ask again in a moment.')
        return reply(`A USDC transfer currently costs about ${formatFee(fee)} USDC in network fees, paid from your USDC balance. The final fee is set by the network.`)
      }
      case 'faucet':
        return reply(`You can get free test USDC from the Circle faucet at ${FAUCET_URL.replace('https://', '')}. Choose Arc Testnet and paste your wallet address.`)
      case 'network':
        return reply(
          `You are on Arc Testnet (chain ID ${ARC_CHAIN_ID}). The RPC is ${rpc.status === 'online' ? `online at block ${rpc.blockNumber.toLocaleString('en-US')}` : rpc.status === 'checking' ? 'being checked' : 'not healthy right now'}, and the USDC contract ${token.status === 'verified' ? 'is verified' : token.status === 'checking' ? 'is being verified' : 'failed verification, so sending is disabled'}.`,
        )
      case 'request':
        if (intent.amountError) return reply(intent.amountError)
        return reply(
          intent.amount ? `I will set up a payment request for ${intent.amount} USDC with a QR code and a shareable link.` : 'I can create a QR code and shareable payment link for your address. You can add an amount there.',
          { action: { kind: 'request', amount: intent.amount, label: 'Create payment request' } },
        )
      case 'help':
        return reply(WELCOME)
      case 'send':
        return handleSend(intent)
      default:
        return reply('I did not catch that. Try "send 5 USDC to 0x…", "request 10 USDC", "my balance" or "last 5 transactions".')
    }
  }

  const handleSend = (intent: Extract<Intent, { type: 'send' }>): Msg => {
    if (intent.amountError) return reply(intent.amountError)

    const lastSent = activity.items.find((item) => item.direction === 'sent' && item.status === 'confirmed')
    let to = intent.to ?? pending.to
    if (!to && intent.lastRecipient) {
      if (!lastSent) return reply('I could not find an earlier recipient in your history. Paste the wallet address to send to.')
      to = lastSent.counterparty
    }

    let amount = intent.amount ?? pending.amount
    if (!amount && intent.max) {
      const fee = estimate.data?.fee
      if (balance === undefined || balance === 0n) return reply('You have no USDC to send yet.')
      const available = usdcToGasToken(ARC_CHAIN_ID, Amount.fromRaw(balance, 6))
      const net = fee ? available.sub(fee) : available
      if (!net.isPositive()) return reply('Your balance is too low to cover the network fee.')
      amount = gasTokenToUsdc(ARC_CHAIN_ID, net).toString()
    }

    if (to) {
      if (!isAddress(to)) return reply('That does not look like a valid wallet address. It should start with 0x and be 42 characters long.')
      if (to === zeroAddress) return reply('You cannot send to the zero address.')
      if (isAddressEqual(to, USDC_ADDRESS)) return reply('That is the USDC token contract. Funds sent there would be lost.')
      if (address && isAddressEqual(to, address)) return reply('That is your own address. Give me a different recipient.')
    }

    if (amount && balance !== undefined) {
      const raw = Amount.parse(amount, 6).raw
      if (raw > balance) {
        setPending({ to })
        return reply(`That is more than your balance of ${displayUsdc(balance)} USDC. Tell me a smaller amount.`)
      }
    }

    if (to && amount) {
      setPending({})
      return reply(`Ready: ${amount} USDC to ${to}. Check the address carefully, then review and confirm the payment in your wallet.`, {
        action: { kind: 'send', to, amount, label: 'Review payment' },
      })
    }

    setPending({ to, amount })
    if (to) return reply(`Got the recipient ${shortAddress(to)}. How much USDC should I send?`)
    if (amount) return reply(`Got it, ${amount} USDC. Who should receive it? Paste a wallet address.`)
    return reply('Tell me the amount and the recipient address, for example "send 5 USDC to 0x…".')
  }

  const submit = (text: string) => {
    const value = text.trim()
    if (!value) return
    const user: Msg = { id: nextId.current++, role: 'user', text: value }
    let intent = parseIntent(value)
    if (intent.type === 'unknown' && (pending.to || pending.amount) && (intent.to || intent.amount)) {
      intent = { type: 'send', to: intent.to, amount: intent.amount, max: false, lastRecipient: false }
    }
    setMessages((current) => [...current, user, answer(intent)])
    setInput('')
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    submit(input)
  }

  const run = (action: Action) => {
    if (action.kind === 'send') onSend(action.to, action.amount)
    else if (action.kind === 'request') onRequest(action.amount)
    else onActivity()
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <PageTitle title="Payment assistant" subtitle="Plain-English help. You approve every payment." onBack={onBack} />

      <div className="card flex h-[min(72dvh,660px)] flex-col overflow-hidden">
        <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite" aria-label="Conversation">
          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.role === 'assistant' && (
                <div className="mr-2 mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
                  <Sparkles className="size-4" />
                </div>
              )}
              <div className="max-w-[85%]">
                <div
                  className="rounded-2xl px-3.5 py-2.5 text-sm text-pretty"
                  style={msg.role === 'user' ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'rgba(255,255,255,0.07)', color: 'var(--ink-2)' }}
                >
                  <span className="break-words">{msg.text}</span>
                </div>
                {msg.txs && (
                  <ul className="mt-2 space-y-1.5">
                    {msg.txs.map((tx) => (
                      <li key={tx.key} className="inner flex items-center gap-2.5 p-2.5 text-xs">
                        {tx.direction === 'received' ? <ArrowDownLeft className="size-4 shrink-0" style={{ color: 'var(--success)' }} /> : <ArrowUpRight className="size-4 shrink-0" style={{ color: 'var(--accent)' }} />}
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold tabular-nums">
                            {tx.direction === 'received' ? '+' : '-'}{displayUsdc(tx.amount)} USDC{tx.status === 'failed' ? ' (failed)' : ''}
                          </div>
                          <div style={{ color: 'var(--subtle)' }}>
                            {tx.direction === 'received' ? 'From' : 'To'}{' '}
                            <a href={addressUrl(tx.counterparty)} target="_blank" rel="noopener noreferrer" className="mono hover:underline">{shortAddress(tx.counterparty)}</a>
                            {' · '}{relativeTime(tx.timestamp)}
                          </div>
                        </div>
                        <a href={txUrl(tx.hash)} target="_blank" rel="noopener noreferrer" aria-label="View transaction on Arc explorer" style={{ color: 'var(--accent)' }}>
                          <ExternalLink className="size-3.5" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {msg.action && (
                  <button type="button" className="btn btn-primary mt-2 !min-h-10" onClick={() => run(msg.action as Action)}>
                    {msg.action.label} <ChevronRight className="size-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t px-4 pb-4 pt-3" style={{ borderColor: 'var(--border)' }}>
          <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
            {SUGGESTIONS.map((suggestion) => (
              <button key={suggestion} type="button" className="btn btn-ghost !min-h-9 shrink-0 !px-3 !text-xs" onClick={() => submit(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit} className="inner flex items-center gap-2 py-1.5 pl-4 pr-1.5">
            <input
              className="field min-h-10 text-sm"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask or give a command…"
              aria-label="Message the payment assistant"
              autoComplete="off"
            />
            <button type="submit" className="btn btn-primary !min-h-10 !px-3" disabled={!input.trim()} aria-label="Send message">
              <Send className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export function AssistantEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="card flex w-full items-center gap-4 p-5 text-left transition-colors hover:bg-white/10">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
        <Sparkles className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="display text-base font-semibold">Payment assistant</div>
        <p className="text-sm text-pretty" style={{ color: 'var(--subtle)' }}>Try "send 5 USDC to 0x…" or "show my last 5 transactions".</p>
      </div>
      <ChevronRight className="size-5 shrink-0" style={{ color: 'var(--subtle)' }} />
    </button>
  )
}
