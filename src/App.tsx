import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount } from 'wagmi'
import { ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { motion, useReducedMotion } from 'framer-motion'
import { Header } from '@/components/Header'
import { BottomNav, type NavView } from '@/components/NavTabs'
import { ConnectScreen } from '@/components/ConnectScreen'
import { BalanceCard } from '@/components/BalanceCard'
import { NetworkStatus } from '@/components/NetworkStatus'
import { ActivityList } from '@/components/ActivityList'
import { SendView } from '@/components/SendView'
import { ReceiveView } from '@/components/ReceiveView'
import { AssistantEntry, AssistantView } from '@/components/AssistantView'
import { RecurringEntry, RecurringView } from '@/components/RecurringView'
import { MerchantEntry, MerchantView } from '@/components/merchant/MerchantView'
import { SplitEntry, SplitView } from '@/components/split/SplitView'
import { SwapEntry, SwapView } from '@/components/swap/SwapView'
import { InsightsView } from '@/components/insights/InsightsView'
import { BridgeEntry, BridgeView } from '@/components/bridge/BridgeView'
import { PageTitle, Notice } from '@/components/ui'
import { useArcNetwork } from '@/hooks/useArcNetwork'
import { useSchedules } from '@/hooks/useSchedules'
import { useMerchant } from '@/hooks/useMerchant'
import { readCheckoutParams } from '@/lib/invoices'
import type { Schedule } from '@/lib/schedules'

type View = 'dashboard' | 'send' | 'receive' | 'activity' | 'assistant' | 'recurring' | 'merchant' | 'split' | 'swap' | 'insights' | 'bridge'

interface Prefill {
  to?: string
  amount?: string
  source: 'link' | 'assistant' | 'schedule' | 'checkout'
  scheduleId?: string
  /** Merchant checkout details from an invoice link. Recipient and amount are locked. */
  checkout?: { memo?: string; biz?: string; inv?: string; exp?: number }
  /** Smart link with a fixed amount: recipient and amount are read-only for the payer. */
  locked?: boolean
}

/** Reads a payment request or merchant checkout link once, on first load. */
function readPaymentRequest(): (Prefill & { to: string }) | undefined {
  const parsed = readCheckoutParams(window.location.search)
  if (!parsed) return undefined
  if (parsed.inv && parsed.amount) {
    return { to: parsed.to, amount: parsed.amount, source: 'checkout', checkout: { memo: parsed.memo, biz: parsed.biz, inv: parsed.inv, exp: parsed.exp } }
  }
  const hasDetails = Boolean(parsed.memo || parsed.exp)
  return {
    to: parsed.to,
    amount: parsed.amount,
    source: 'link',
    locked: parsed.lock,
    checkout: hasDetails ? { memo: parsed.memo, exp: parsed.exp } : undefined,
  }
}

function clearRequestFromUrl() {
  if (window.location.search) window.history.replaceState(null, '', window.location.pathname)
}

export default function App() {
  const { address, isConnected, isReconnecting } = useAccount()
  const { isWrongNetwork, switchToArc, isSwitching, switchError } = useArcNetwork()
  const [request, setRequest] = useState<Prefill | undefined>(readPaymentRequest)
  const [receiveAmount, setReceiveAmount] = useState<string>()
  const schedules = useSchedules()
  const merchant = useMerchant()
  const notified = useRef(new Set<string>())

  // Remind (once per due date) while the app is open. Nothing is ever sent automatically.
  useEffect(() => {
    for (const schedule of schedules.due) {
      const key = `${schedule.id}:${schedule.nextDue}`
      if (notified.current.has(key)) continue
      notified.current.add(key)
      toast.info(`Recurring payment due: ${schedule.amount} USDC`, { description: schedule.label ?? 'Open Recurring payments to review and confirm it.', duration: 8000 })
    }
  }, [schedules.due])
  const [view, setView] = useState<View>(() => (readPaymentRequest() ? 'send' : 'dashboard'))

  const go = useCallback((next: View) => {
    if (next !== 'send') {
      setRequest(undefined)
      clearRequestFromUrl()
    }
    if (next !== 'receive') setReceiveAmount(undefined)
    setView(next)
    window.scrollTo({ top: 0 })
  }, [])

  const openSend = (to?: string, amount?: string) => {
    setRequest({ to, amount, source: 'assistant' })
    setView('send')
    window.scrollTo({ top: 0 })
  }

  const openSchedulePayment = (schedule: Schedule) => {
    setRequest({ to: schedule.to, amount: schedule.amount, source: 'schedule', scheduleId: schedule.id })
    setView('send')
    window.scrollTo({ top: 0 })
  }

  const openReceive = (amount?: string) => {
    setReceiveAmount(amount)
    setView('receive')
    window.scrollTo({ top: 0 })
  }

  const scheduleId = request?.scheduleId
  const markPaid = schedules.markPaid
  const handleConfirmed = useCallback(
    (payment: { hash: string; to: `0x${string}`; amount: string }) => {
      if (scheduleId) markPaid(scheduleId, payment)
    },
    [scheduleId, markPaid],
  )

  const connected = isConnected && address
  const reduceMotion = useReducedMotion()

  return (
    <div className="min-h-dvh pb-28 md:pb-16">
      <Header view={view} onNavigate={(next: NavView) => go(next)} />

      <main className="mx-auto w-full max-w-5xl px-4 pt-5 md:pt-8">
        {isReconnecting && !connected ? (
          <p className="py-24 text-center text-sm" style={{ color: 'var(--subtle)' }}>Reconnecting your wallet…</p>
        ) : !connected ? (
          <ConnectScreen request={request?.to ? { to: request.to, amount: request.amount, memo: request.checkout?.memo } : undefined} />
        ) : (
          <>
            {isWrongNetwork && view !== 'send' && view !== 'bridge' && (
              <div className="mb-4">
                <Notice
                  tone="warning"
                  icon={<ShieldAlert className="size-5" />}
                  action={
                    <button type="button" className="btn btn-primary !min-h-9 !px-3" onClick={switchToArc} disabled={isSwitching}>
                      {isSwitching ? 'Switching…' : 'Switch to Arc Testnet'}
                    </button>
                  }
                >
                  Your wallet is on a different network. ArcPay only works on Arc Testnet (chain ID 5042002).
                  {switchError && ' The switch was not completed. Try again or change the network in your wallet.'}
                </Notice>
              </div>
            )}

            <motion.div
              key={view}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
            {view === 'dashboard' && (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                <div className="space-y-5">
                  <BalanceCard onSend={() => go('send')} onReceive={() => go('receive')} />
                  <div className="grid grid-cols-2 gap-3">
                    <RecurringEntry store={schedules} onOpen={() => go('recurring')} />
                    <AssistantEntry onOpen={() => go('assistant')} />
                    <MerchantEntry store={merchant} now={schedules.now} onOpen={() => go('merchant')} />
                    <SplitEntry onOpen={() => go('split')} />
                    <SwapEntry onOpen={() => go('swap')} />
                    <BridgeEntry onOpen={() => go('bridge')} />
                  </div>
                  <NetworkStatus />
                </div>
                <ActivityList address={address} limit={5} onViewAll={() => go('activity')} />
              </div>
            )}
            {view === 'send' && <SendView key={`${request?.to ?? 'manual'}:${request?.amount ?? ''}`} initialTo={request?.to} initialAmount={request?.amount} source={request?.source} locked={request?.source === 'checkout' || Boolean(request?.locked)} checkout={request?.checkout} onConfirmed={handleConfirmed} onBack={() => go('dashboard')} />}
            {view === 'receive' && <ReceiveView key={receiveAmount ?? 'none'} initialAmount={receiveAmount} onBack={() => go('dashboard')} />}
            {view === 'insights' && (
              <InsightsView schedules={schedules} merchant={merchant} onBack={() => go('dashboard')} onOpenRecurring={() => go('recurring')} onOpenMerchant={() => go('merchant')} />
            )}
            {view === 'bridge' && <BridgeView onBack={() => go('dashboard')} />}
            {view === 'swap' && <SwapView onBack={() => go('dashboard')} />}
            {view === 'split' && <SplitView onBack={() => go('dashboard')} />}
            {view === 'merchant' && <MerchantView store={merchant} onBack={() => go('dashboard')} />}
            {view === 'recurring' && <RecurringView store={schedules} onPay={openSchedulePayment} onBack={() => go('dashboard')} />}
            {view === 'assistant' && (
              <AssistantView onBack={() => go('dashboard')} onSend={openSend} onRequest={openReceive} onActivity={() => go('activity')} />
            )}
            {view === 'activity' && (
              <div className="mx-auto w-full max-w-2xl">
                <PageTitle title="Transactions" subtitle="USDC transfers on Arc Testnet" onBack={() => go('dashboard')} />
                <ActivityList address={address} />
              </div>
            )}
            </motion.div>
          </>
        )}
      </main>

      {connected && <BottomNav view={view} onNavigate={(next: NavView) => go(next)} />}
    </div>
  )
}
