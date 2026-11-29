import { useCallback, useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import {
  loadBusinessName,
  loadInvoices,
  saveBusinessName,
  saveInvoices,
  withReferenceCode,
  MAX_INVOICES,
  type Invoice,
} from '@/lib/invoices'

interface State {
  owner?: string
  invoices: Invoice[]
  name: string
}

export interface NewInvoice {
  memo: string
  base: string
  expiresAt?: number
}

/** Merchant invoices and business name for the connected wallet, stored in this browser. */
export function useMerchant() {
  const { address } = useAccount()
  const [state, setState] = useState<State>(() => ({ owner: address, invoices: loadInvoices(address), name: loadBusinessName(address) }))

  // When the wallet changes, show that wallet's saved data without an extra effect pass.
  const current = useMemo<State>(
    () => (state.owner === address ? state : { owner: address, invoices: loadInvoices(address), name: loadBusinessName(address) }),
    [state, address],
  )

  const updateInvoices = useCallback(
    (change: (invoices: Invoice[]) => Invoice[]) => {
      setState((previous) => {
        const base = previous.owner === address ? previous : { owner: address, invoices: loadInvoices(address), name: loadBusinessName(address) }
        const invoices = change(base.invoices)
        saveInvoices(address, invoices)
        return { ...base, invoices }
      })
    },
    [address],
  )

  /** Creates an invoice and returns it, or an error message. Uses a fresh read so codes never collide. */
  const create = useCallback(
    (input: NewInvoice): { invoice?: Invoice; error?: string } => {
      const existing = current.invoices
      if (existing.length >= MAX_INVOICES) return { error: `You have reached ${MAX_INVOICES} invoices. Delete old ones first.` }
      const open = existing.filter((i) => !i.paid && !i.cancelled)
      const total = withReferenceCode(input.base, open)
      if (!total) return { error: 'Could not assign a unique reference code. Try again.' }
      const invoice: Invoice = {
        id: crypto.randomUUID().replace(/-/g, '').slice(0, 8),
        memo: input.memo,
        base: input.base,
        total,
        createdAt: Date.now(),
        expiresAt: input.expiresAt,
      }
      updateInvoices((list) => [invoice, ...list])
      return { invoice }
    },
    [current.invoices, updateInvoices],
  )

  const cancel = useCallback((id: string) => updateInvoices((list) => list.map((i) => (i.id === id && !i.paid ? { ...i, cancelled: true } : i))), [updateInvoices])
  const remove = useCallback((id: string) => updateInvoices((list) => list.filter((i) => i.id !== id)), [updateInvoices])

  const markPaid = useCallback(
    (id: string, paid: NonNullable<Invoice['paid']>) =>
      updateInvoices((list) => list.map((i) => (i.id === id && !i.paid ? { ...i, paid } : i))),
    [updateInvoices],
  )

  const setName = useCallback(
    (name: string) => {
      saveBusinessName(address, name)
      setState((previous) => ({ ...(previous.owner === address ? previous : { owner: address, invoices: loadInvoices(address), name: '' }), name }))
    },
    [address],
  )

  return { invoices: current.invoices, name: current.name, create, cancel, remove, markPaid, setName }
}

export type MerchantStore = ReturnType<typeof useMerchant>
