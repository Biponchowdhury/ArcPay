import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'

export function CopyButton({ value, label = 'Copy', disabled }: { value: string; label?: string; disabled?: boolean }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('Could not copy. Select the text and copy it manually.')
    }
  }

  return (
    <button type="button" className="icon-btn" onClick={() => void copy()} disabled={disabled} aria-label={copied ? 'Copied' : label} title={label}>
      {copied ? <Check className="size-4" style={{ color: 'var(--success)' }} /> : <Copy className="size-4" />}
    </button>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />
}

export function Notice({
  tone = 'info',
  icon,
  children,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success'
  icon?: ReactNode
  children: ReactNode
  action?: ReactNode
}) {
  const color = { info: 'var(--accent)', warning: 'var(--warning)', danger: 'var(--danger)', success: 'var(--success)' }[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className="flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm text-pretty"
      style={{ border: `1px solid ${color}55`, background: `${color}14`, color: 'var(--ink-2)' }}
    >
      {icon && <span style={{ color }} className="shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}

export function PageTitle({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to dashboard">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>
      <div>
        <h1 className="display text-2xl font-bold text-balance">{title}</h1>
        {subtitle && <p className="text-xs" style={{ color: 'var(--subtle)' }}>{subtitle}</p>}
      </div>
    </div>
  )
}
