export type TxErrorKind = 'rejected' | 'insufficient' | 'network' | 'reverted' | 'wrong-chain' | 'unknown'

export interface ParsedTxError {
  kind: TxErrorKind
  message: string
}

function collect(error: unknown): string {
  const parts: string[] = []
  let current: unknown = error
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === 'object') {
      const e = current as { shortMessage?: unknown; message?: unknown; name?: unknown; code?: unknown; cause?: unknown }
      for (const value of [e.shortMessage, e.message, e.name]) if (typeof value === 'string') parts.push(value)
      if (typeof e.code === 'number') parts.push(`code ${e.code}`)
      current = e.cause
    } else {
      if (typeof current === 'string') parts.push(current)
      break
    }
  }
  return parts.join(' | ').toLowerCase()
}

/** Turns a wallet / RPC / viem error into short, user-facing copy. Never exposes raw error dumps. */
export function parseTxError(error: unknown): ParsedTxError {
  const text = collect(error)
  if (text.includes('user rejected') || text.includes('user denied') || text.includes('code 4001') || text.includes('rejected the request')) {
    return { kind: 'rejected', message: 'You cancelled the request in your wallet. Nothing was sent.' }
  }
  if (text.includes('insufficient funds') || text.includes('exceeds balance') || text.includes('transfer amount exceeds')) {
    return { kind: 'insufficient', message: 'Insufficient USDC balance for this amount plus the network fee.' }
  }
  if (text.includes('chain mismatch') || text.includes('does not match the target chain') || text.includes('switch chain')) {
    return { kind: 'wrong-chain', message: 'Your wallet is on a different network. Switch to Arc Testnet and try again.' }
  }
  if (text.includes('reverted') || text.includes('execution reverted')) {
    return { kind: 'reverted', message: 'The transfer was rejected by the token contract.' }
  }
  if (text.includes('network') || text.includes('timeout') || text.includes('timed out') || text.includes('fetch') || text.includes('http request failed') || text.includes('rpc')) {
    return { kind: 'network', message: 'Network or RPC issue. Check your connection and try again.' }
  }
  return { kind: 'unknown', message: 'Something went wrong. Please try again.' }
}
