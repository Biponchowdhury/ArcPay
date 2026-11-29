import { ArrowDownLeft, ArrowDownUp, ArrowUpRight, ArrowLeftRight, BarChart3, CalendarClock, GitFork, History, Home, Sparkles, Store, type LucideIcon } from 'lucide-react'

export type NavView = 'dashboard' | 'activity' | 'send' | 'receive' | 'recurring' | 'assistant' | 'merchant' | 'split' | 'swap' | 'insights' | 'bridge'

const ITEMS: { id: NavView; label: string; icon: LucideIcon; desktopOnly?: boolean }[] = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'activity', label: 'Activity', icon: History },
  { id: 'send', label: 'Send', icon: ArrowUpRight },
  { id: 'receive', label: 'Receive', icon: ArrowDownLeft },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'recurring', label: 'Recurring', icon: CalendarClock, desktopOnly: true },
  { id: 'assistant', label: 'Assistant', icon: Sparkles },
  { id: 'merchant', label: 'Merchant', icon: Store, desktopOnly: true },
  { id: 'split', label: 'Splitter', icon: GitFork, desktopOnly: true },
  { id: 'swap', label: 'Swap', icon: ArrowDownUp, desktopOnly: true },
  { id: 'bridge', label: 'Bridge', icon: ArrowLeftRight, desktopOnly: true },
]

interface Props {
  view: string
  onNavigate: (view: NavView) => void
}

/** Pill tabs for the header on wide screens. */
export function TopNav({ view, onNavigate }: Props) {
  return (
    <nav aria-label="Primary" className="hidden items-center gap-1 rounded-2xl p-1 md:flex" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)' }}>
      {ITEMS.map(({ id, label, icon: Icon }) => {
        const active = view === id
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={active ? 'page' : undefined}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2"
            style={active ? { background: 'var(--accent)', color: 'var(--accent-ink)', outlineColor: 'var(--accent)' } : { color: 'var(--muted)', outlineColor: 'var(--accent)' }}
          >
            <Icon className="size-4" />
            <span className="hidden lg:inline">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}

/** Fixed tab bar for phones. */
export function BottomNav({ view, onNavigate }: Props) {
  return (
    <nav aria-label="Primary" className="bottom-nav md:hidden">
      <ul className="mx-auto flex max-w-md items-stretch justify-between px-2 py-1.5">
        {ITEMS.filter((item) => !item.desktopOnly).map(({ id, label, icon: Icon }) => {
          const active = view === id
          return (
            <li key={id} className="flex-1">
              <button
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-[52px] w-full flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
                style={{ color: active ? 'var(--accent)' : 'var(--subtle)', background: active ? 'rgba(172,198,233,0.12)' : 'transparent', outlineColor: 'var(--accent)' }}
              >
                <Icon className="size-5" />
                {label}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
