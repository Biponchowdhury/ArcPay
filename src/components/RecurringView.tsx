import { useMemo, useState, type FormEvent } from 'react'
import { useAccount } from 'wagmi'
import { isAddress, isAddressEqual, zeroAddress } from 'viem'
import { CalendarClock, ChevronRight, ExternalLink, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AmountError, parseAmount } from '@/onchain-money'
import { ARC_CHAIN_ID, USDC_ADDRESS, addressUrl, txUrl } from '@/lib/arc'
import { fullDate, relativeTime, shortAddress, shortHash } from '@/lib/format'
import { FREQUENCIES, frequencyLabel, isDue, startOfLocalDay, type Frequency, type Schedule } from '@/lib/schedules'
import { MAX_SCHEDULES, type ScheduleStore } from '@/hooks/useSchedules'
import { Notice, PageTitle } from './ui'

const todayInput = (now: number) => {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const parseDateInput = (value: string): number | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? undefined : date.getTime()
}

export function RecurringView({
  store,
  onPay,
  onBack,
}: {
  store: ScheduleStore
  onPay: (schedule: Schedule) => void
  onBack: () => void
}) {
  const { address } = useAccount()
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [frequency, setFrequency] = useState<Frequency>('monthly')
  const [startDate, setStartDate] = useState(() => todayInput(store.now))
  const [label, setLabel] = useState('')
  const [showErrors, setShowErrors] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string>()

  const errors = useMemo(() => {
    const result: { to?: string; amount?: string; date?: string } = {}
    const recipient = to.trim()
    if (!isAddress(recipient)) result.to = 'Enter a valid wallet address starting with 0x.'
    else if (recipient === zeroAddress) result.to = 'You cannot pay the zero address.'
    else if (isAddressEqual(recipient, USDC_ADDRESS)) result.to = 'That is the USDC token contract. Funds sent there would be lost.'
    else if (address && isAddressEqual(recipient, address)) result.to = 'That is your own address.'

    try {
      if (!parseAmount(ARC_CHAIN_ID, amount || '0').isPositive()) result.amount = 'Amount must be greater than zero.'
    } catch (error) {
      result.amount = error instanceof AmountError ? 'Use a valid amount with up to 6 decimals.' : 'Enter a valid amount.'
    }

    const first = parseDateInput(startDate)
    if (first === undefined) result.date = 'Pick a start date.'
    else if (first < startOfLocalDay(store.now)) result.date = 'The start date cannot be in the past.'
    return result
  }, [to, amount, startDate, address, store.now])

  const hasErrors = Boolean(errors.to || errors.amount || errors.date)
  const atLimit = store.items.length >= MAX_SCHEDULES

  const create = (event: FormEvent) => {
    event.preventDefault()
    setShowErrors(true)
    const first = parseDateInput(startDate)
    if (hasErrors || first === undefined || atLimit) return
    store.add({
      to: to.trim() as `0x${string}`,
      amount: parseAmount(ARC_CHAIN_ID, amount).toString(),
      frequency,
      label: label.trim(),
      firstDue: first,
    })
    toast.success('Recurring payment saved')
    setTo('')
    setAmount('')
    setLabel('')
    setShowErrors(false)
  }

  const sorted = [...store.items].sort((a, b) => a.nextDue - b.nextDue)

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageTitle title="Recurring payments" subtitle="Schedules with a reminder and one-tap review" onBack={onBack} />

      <div className="mb-4">
        <Notice tone="info" icon={<CalendarClock className="size-5" />}>
          Payments are never sent automatically. When one is due, ArcPay reminds you while the app is open, and you review and confirm it in your wallet. Schedules are saved in this browser only.
        </Notice>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <form onSubmit={create} noValidate className="card self-start p-5">
          <h2 className="label mb-4">New schedule</h2>

          <label className="label" htmlFor="rec-to">Recipient address</label>
          <div className="inner mt-2 p-3" style={showErrors && errors.to ? { borderColor: 'var(--danger)' } : undefined}>
            <input id="rec-to" className="field mono text-sm" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} />
          </div>
          {showErrors && errors.to && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{errors.to}</p>}

          <label className="label mt-4 block" htmlFor="rec-amount">Amount (USDC)</label>
          <div className="inner mt-2 p-3" style={showErrors && errors.amount ? { borderColor: 'var(--danger)' } : undefined}>
            <input
              id="rec-amount"
              className="field display text-2xl font-bold tabular-nums"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                const value = e.target.value.replace(',', '.')
                if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
              }}
              placeholder="0.00"
              autoComplete="off"
            />
          </div>
          {showErrors && errors.amount && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{errors.amount}</p>}

          <div className="label mt-4" id="rec-freq">Repeats</div>
          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="rec-freq">
            {FREQUENCIES.map((f) => (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={frequency === f.value}
                onClick={() => setFrequency(f.value)}
                className="min-h-11 rounded-xl text-sm font-semibold transition-colors"
                style={frequency === f.value ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : { background: 'rgba(255,255,255,0.06)', color: 'var(--muted)', border: '1px solid var(--border)' }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <label className="label mt-4 block" htmlFor="rec-start">First payment date</label>
          <div className="inner mt-2 p-3" style={showErrors && errors.date ? { borderColor: 'var(--danger)' } : undefined}>
            <input id="rec-start" type="date" className="field text-sm [color-scheme:dark]" value={startDate} min={todayInput(store.now)} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          {showErrors && errors.date && <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>{errors.date}</p>}

          <label className="label mt-4 block" htmlFor="rec-label">Note (optional)</label>
          <div className="inner mt-2 p-3">
            <input id="rec-label" className="field text-sm" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="Rent, subscription…" autoComplete="off" />
          </div>

          <button type="submit" className="btn btn-primary mt-5 w-full" disabled={atLimit}>
            <Plus className="size-4" /> Save schedule
          </button>
          {atLimit && <p className="mt-2 text-xs" style={{ color: 'var(--warning)' }}>You have reached {MAX_SCHEDULES} schedules. Delete one to add another.</p>}
        </form>

        <section aria-label="Your schedules" className="space-y-3">
          {sorted.length === 0 ? (
            <div className="card p-8 text-center">
              <CalendarClock className="mx-auto size-8" style={{ color: 'var(--subtle)' }} />
              <p className="display mt-3 text-lg font-semibold">No schedules yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-pretty" style={{ color: 'var(--subtle)' }}>
                Add rent, a subscription or a regular transfer and ArcPay will remind you when it is due.
              </p>
            </div>
          ) : (
            sorted.map((schedule) => {
              const due = isDue(schedule, store.now)
              return (
                <article key={schedule.id} className="card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="display truncate text-base font-semibold">{schedule.label || `Payment to ${shortAddress(schedule.to)}`}</h3>
                      <a href={addressUrl(schedule.to)} target="_blank" rel="noopener noreferrer" className="mono text-xs hover:underline" style={{ color: 'var(--subtle)' }} title={schedule.to}>
                        {shortAddress(schedule.to, 8, 6)}
                      </a>
                    </div>
                    <div className="text-right">
                      <div className="display text-lg font-bold tabular-nums">{schedule.amount}</div>
                      <div className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--subtle)' }}>USDC · {frequencyLabel(schedule.frequency)}</div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--subtle)' }}>
                    {schedule.paused ? (
                      <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: 'var(--surface-strong)', color: 'var(--muted)' }}>Paused</span>
                    ) : due ? (
                      <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: 'rgba(242,200,121,0.16)', color: 'var(--warning)' }}>Due now</span>
                    ) : (
                      <span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: 'rgba(141,216,159,0.14)', color: 'var(--success)' }}>Active</span>
                    )}
                    <span title={fullDate(schedule.nextDue)}>Next: {new Date(schedule.nextDue).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} ({relativeTime(schedule.nextDue, store.now)})</span>
                  </div>
                  {schedule.lastTxHash && schedule.lastPaidAt && (
                    <div className="mt-1.5 flex items-center gap-1 text-xs" style={{ color: 'var(--subtle)' }}>
                      Last paid {relativeTime(schedule.lastPaidAt, store.now)} ·{' '}
                      <a href={txUrl(schedule.lastTxHash)} target="_blank" rel="noopener noreferrer" className="mono inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--accent)' }}>
                        {shortHash(schedule.lastTxHash)} <ExternalLink className="size-3" />
                      </a>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" className={`btn !min-h-10 ${due ? 'btn-primary' : 'btn-ghost'}`} onClick={() => onPay(schedule)}>
                      {due ? 'Review and pay' : 'Pay early'} <ChevronRight className="size-4" />
                    </button>
                    <button type="button" className="btn btn-ghost !min-h-10 !px-3" onClick={() => store.setPaused(schedule.id, !schedule.paused)} aria-label={schedule.paused ? 'Resume schedule' : 'Pause schedule'}>
                      {schedule.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                      {schedule.paused ? 'Resume' : 'Pause'}
                    </button>
                    {confirmDelete === schedule.id ? (
                      <button type="button" className="btn !min-h-10 !px-3" style={{ background: 'var(--danger)', color: '#fff' }} onClick={() => { store.remove(schedule.id); setConfirmDelete(undefined) }}>
                        Confirm delete
                      </button>
                    ) : (
                      <button type="button" className="icon-btn" onClick={() => setConfirmDelete(schedule.id)} aria-label="Delete schedule" title="Delete schedule">
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </article>
              )
            })
          )}
        </section>
      </div>
    </div>
  )
}

export function RecurringEntry({ store, onOpen }: { store: ScheduleStore; onOpen: () => void }) {
  const active = store.items.filter((s) => !s.paused).length
  const dueCount = store.due.length
  return (
    <button type="button" onClick={onOpen} className="card tile">
      <div className="flex items-center justify-between">
        <div className="flex size-10 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
          <CalendarClock className="size-5" />
        </div>
        {dueCount > 0 && (
          <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'rgba(242,200,121,0.18)', color: 'var(--warning)' }}>
            {dueCount} due
          </span>
        )}
      </div>
      <div>
        <div className="display text-base font-semibold">Recurring</div>
        <p className="mt-0.5 text-xs text-pretty" style={{ color: dueCount ? 'var(--warning)' : 'var(--subtle)' }}>
          {dueCount ? `${dueCount} payment${dueCount === 1 ? '' : 's'} ready to review` : active ? `${active} active schedule${active === 1 ? '' : 's'}` : 'Rent, subscriptions and regular transfers.'}
        </p>
      </div>
    </button>
  )
}
