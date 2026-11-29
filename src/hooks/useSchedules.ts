import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { isAddressEqual, type Address } from 'viem'
import {
  isDue,
  loadSchedules,
  nextFutureDue,
  saveSchedules,
  type Frequency,
  type Schedule,
} from '@/lib/schedules'

export const MAX_SCHEDULES = 20

export interface NewSchedule {
  to: Address
  amount: string
  frequency: Frequency
  label?: string
  firstDue: number
}

/** Recurring payment schedules for the connected wallet, plus a clock that flags due payments. */
export function useSchedules() {
  const { address } = useAccount()
  const [state, setState] = useState<{ owner?: string; items: Schedule[] }>(() => ({ owner: address, items: loadSchedules(address) }))
  const [now, setNow] = useState(() => Date.now())
  // When the wallet changes, show that wallet's saved schedules without an extra effect pass.
  const items = useMemo(() => (state.owner === address ? state.items : loadSchedules(address)), [state, address])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const update = useCallback(
    (change: (current: Schedule[]) => Schedule[]) => {
      setState((previous) => {
        const base = previous.owner === address ? previous.items : loadSchedules(address)
        const next = change(base)
        saveSchedules(address, next)
        return { owner: address, items: next }
      })
    },
    [address],
  )

  const add = useCallback(
    (input: NewSchedule) => {
      const created = Date.now()
      update((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          to: input.to,
          amount: input.amount,
          frequency: input.frequency,
          label: input.label || undefined,
          anchorDay: new Date(input.firstDue).getDate(),
          nextDue: input.firstDue,
          paused: false,
          paidCount: 0,
          createdAt: created,
        },
      ])
    },
    [update],
  )

  const remove = useCallback((id: string) => update((current) => current.filter((s) => s.id !== id)), [update])

  const setPaused = useCallback(
    (id: string, paused: boolean) => update((current) => current.map((s) => (s.id === id ? { ...s, paused } : s))),
    [update],
  )

  /** Advances a schedule after a confirmed payment. Ignored unless recipient and amount match the schedule. */
  const markPaid = useCallback(
    (id: string, paid: { hash: string; to: Address; amount: string }) =>
      update((current) =>
        current.map((s) => {
          if (s.id !== id || !isAddressEqual(s.to, paid.to) || Number(s.amount) !== Number(paid.amount)) return s
          const paidAt = Date.now()
          return {
            ...s,
            paidCount: s.paidCount + 1,
            lastPaidAt: paidAt,
            lastTxHash: paid.hash,
            nextDue: nextFutureDue(s.nextDue, s.frequency, s.anchorDay, paidAt),
          }
        }),
      ),
    [update],
  )

  const due = useMemo(() => items.filter((s) => isDue(s, now)).sort((a, b) => a.nextDue - b.nextDue), [items, now])

  return { items, due, now, add, remove, setPaused, markPaid }
}

export type ScheduleStore = ReturnType<typeof useSchedules>
