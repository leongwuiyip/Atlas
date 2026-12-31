'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, BookOpen, FileText, TrendingUp, type LucideIcon } from 'lucide-react'

// Icons live here in the client component — never passed as props from the server
const ICON_MAP: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/subjects':  BookOpen,
  '/stats':     TrendingUp,
  '/logs':      FileText,
  '/past-papers': FileText,
  '/demo':          LayoutDashboard,
  '/demo/subjects': BookOpen,
  '/demo/stats':    TrendingUp,
  '/demo/logs':     FileText,
}

interface Props {
  href: string
  children: React.ReactNode
  variant?: 'header' | 'mobile-bottom'
}

/**
 * Nav link with active state highlighting.
 * Looks up its own icon by href — avoids passing functions from Server → Client.
 */
export default function NavLink({ href, children, variant = 'header' }: Props) {
  const pathname = usePathname()
  const isRoot = href === '/dashboard' || href === '/demo'
  const isActive = pathname === href || (!isRoot && pathname.startsWith(href))
  const Icon = ICON_MAP[href]
  const isMobileBottom = variant === 'mobile-bottom'

  return (
    <Link
      href={href}
      aria-current={isActive ? 'page' : undefined}
      className={isMobileBottom ? 'app-mobile-bottom-link' : undefined}
      style={{
        display: 'inline-flex',
        flex: isMobileBottom ? '1 1 0' : undefined,
        flexDirection: isMobileBottom ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: isMobileBottom ? 2 : 6,
        height: isMobileBottom ? 56 : 32,
        minWidth: 0,
        padding: isMobileBottom ? '4px 2px' : '0 12px',
        borderRadius: 'var(--radius-md)',
        fontSize: isMobileBottom ? '0.6875rem' : '0.875rem',
        fontWeight: isActive ? 600 : 500,
        color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
        background: isActive ? 'var(--bg-active)' : 'transparent',
        textDecoration: 'none',
        transition: 'color 150ms ease, background 150ms ease',
      }}
    >
      {Icon && <Icon size={isMobileBottom ? 19 : 15} strokeWidth={isActive ? 2.5 : 2} />}
      {children}
    </Link>
  )
}
